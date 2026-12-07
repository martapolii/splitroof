const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// #234. Its own fake model: each question picks one of the balance functions.
jest.mock("../src/services/assistantModel", () => {
  const picks = {
    "What is my net balance?": "my_net_balance",
    "How much do I owe?": "my_debts",
    "How much am I owed?": "owed_to_me",
  };
  return {
    async chooseFunction(question) {
      return picks[question] ? { name: picks[question], input: {} } : null;
    },
  };
});

jest.mock("../src/config/firebase", () => require("./helpers/assistantFirestore")());

const app = require("../src/app");
const db = require("../src/config/firebase");
const { netBalanceAnswer } = require("../src/services/assistantService");

const NET = "What is my net balance?";
const OWE = "How much do I owe?";
const OWED = "How much am I owed?";

// "$30.00" from 3000, the same format as the assistant
function money(cents) {
  return `$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

let nextExpense = 1;
function expense(payerId, shares) {
  db.docs[`expenses/x${nextExpense++}`] = {
    householdId: "houseA",
    amountCents: shares.reduce((sum, [, cents]) => sum + cents, 0),
    payerId,
    category: "Groceries",
    date: "2026-11-15",
    shares: shares.map(([userId, amountCents]) => ({ userId, amountCents })),
  };
}

function payment(id, payerId, receiverId, amountCents) {
  db.docs[`settlements/${id}`] = { householdId: "houseA", payerId, receiverId, amountCents, date: "2026-11-30" };
}

function household(members) {
  db.reset();
  db.docs["households/houseA"] = { name: "Apartment A", adminId: members[0][0], memberIds: members.map(([id]) => id), inviteCode: "AAAAAAAA" };
  for (const [id, username] of members) db.docs[`users/${id}`] = { username };
}

function authenticate() {
  // "<id>-token" signs in as that user
  mockVerifyIdToken.mockImplementation(async (token) => {
    if (token.endsWith("-token")) return { uid: token.slice(0, -"-token".length) };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

async function ask(userId, question) {
  const res = await request(app).post("/api/households/houseA/assistant")
    .set("Authorization", `Bearer ${userId}-token`).send({ question });
  expect(res.status).toBe(200);
  return res.body.answer;
}

async function get(userId, route) {
  const res = await request(app).get(`/api/households/houseA/${route}`).set("Authorization", `Bearer ${userId}-token`);
  expect(res.status).toBe(200);
  return res.body;
}

function amountsIn(text) {
  return text.match(/\$[\d,]+\.\d{2}/g) || [];
}

// Every amount in the assistant's three answers for this user must come from the
// balances, debts and owed-to-me routes, and nothing else.
async function expectAnswersMatchRoutes(userId) {
  const balances = await get(userId, "balances");
  const { debts } = await get(userId, "debts");
  const { owedToMe, totalCents } = await get(userId, "owed-to-me");

  const balanceCents = balances.find((row) => row.userId === userId).balanceCents;
  const net = netBalanceAnswer(balanceCents);
  const mine = debts.filter((debt) => debt.fromUserId === userId);

  expect(await ask(userId, NET)).toBe(net);

  const oweAnswer = await ask(userId, OWE);
  expect(oweAnswer).toContain(net);
  for (const debt of mine) expect(oweAnswer).toContain(`${debt.toUsername} ${money(debt.amountCents)}`);
  expect(amountsIn(oweAnswer)).toEqual([...mine.map((debt) => money(debt.amountCents)), ...amountsIn(net)]);

  const owedAnswer = await ask(userId, OWED);
  expect(owedAnswer).toContain(net);
  for (const row of owedToMe) expect(owedAnswer).toContain(`${row.username} owes you ${money(row.amountCents)}`);
  expect(amountsIn(owedAnswer)).toEqual([...owedToMe.map((row) => money(row.amountCents)), ...amountsIn(net)]);
  expect(owedToMe.reduce((sum, row) => sum + row.amountCents, 0)).toBe(totalCents);
}

describe("the assistant's numbers match the balance routes (#234)", () => {
  beforeEach(() => {
    authenticate();
  });

  describe("C pays $60 for C and U, U pays $60 for U and B", () => {
    beforeEach(() => {
      household([["c", "C"], ["u", "U"], ["b", "B"]]);
      expense("c", [["c", 3000], ["u", 3000]]);
      expense("u", [["u", 3000], ["b", 3000]]);
    });

    it("the routes give U a $0 net balance, U owes C $30 and B owes U $30", async () => {
      const balances = await get("u", "balances");
      const { debts } = await get("u", "debts");
      const owed = await get("u", "owed-to-me");

      expect(balances.find((row) => row.userId === "u").balanceCents).toBe(0);
      expect(debts).toEqual(expect.arrayContaining([
        expect.objectContaining({ fromUserId: "u", toUserId: "c", amountCents: 3000 }),
        expect.objectContaining({ fromUserId: "b", toUserId: "u", amountCents: 3000 }),
      ]));
      expect(debts).toHaveLength(2);
      expect(owed).toEqual({ owedToMe: [{ userId: "b", username: "B", amountCents: 3000 }], totalCents: 3000 });
    });

    it("the assistant gives U the $0 net balance and both direct debts, each with its label", async () => {
      expect(await ask("u", NET)).toBe("Your net balance is $0.00, so you are all settled up.");
      expect(await ask("u", OWE)).toBe("You owe C $30.00 directly. Your net balance is $0.00, so you are all settled up.");
      expect(await ask("u", OWED)).toBe("B owes you $30.00 directly. Your net balance is $0.00, so you are all settled up.");
    });

    it.each(["c", "u", "b"])("every amount the assistant gives %s matches the routes", async (userId) => {
      await expectAnswersMatchRoutes(userId);
    });
  });

  describe("after recorded payments", () => {
    // alex pays $90 for alex, sam and pat. sam pays alex back in full, pat pays $10 of $30.
    beforeEach(() => {
      household([["alex", "Alex"], ["sam", "Sam"], ["pat", "Pat"]]);
      expense("alex", [["alex", 3000], ["sam", 3000], ["pat", 3000]]);
      payment("s1", "sam", "alex", 3000);
      payment("s2", "pat", "alex", 1000);
    });

    it("the assistant counts the payments the same way as the routes", async () => {
      expect(await ask("sam", OWE)).toBe("You don't owe anyone directly. Your net balance is $0.00, so you are all settled up.");
      expect(await ask("pat", OWE)).toBe("You owe Alex $20.00 directly. Your net balance is -$20.00, so you owe $20.00 overall.");
      expect(await ask("alex", OWED)).toBe(
        "Pat owes you $20.00 directly. Your net balance is $20.00, so the household owes you $20.00 overall."
      );
    });

    it.each(["alex", "sam", "pat"])("every amount the assistant gives %s matches the routes", async (userId) => {
      await expectAnswersMatchRoutes(userId);
    });
  });

  describe("with several debts each way and amounts over $1,000", () => {
    beforeEach(() => {
      household([["alex", "Alex"], ["sam", "Sam"], ["pat", "Pat"], ["lee", "Lee"]]);
      expense("alex", [["alex", 60000], ["sam", 60000], ["pat", 60000], ["lee", 60000]]);
      expense("sam", [["sam", 1250], ["pat", 1250], ["lee", 1250]]);
      expense("lee", [["alex", 333], ["lee", 333]]);
      payment("s1", "pat", "alex", 10000);
    });

    it.each(["alex", "sam", "pat", "lee"])("every amount the assistant gives %s matches the routes", async (userId) => {
      await expectAnswersMatchRoutes(userId);
    });
  });
});
