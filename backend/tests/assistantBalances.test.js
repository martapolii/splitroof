const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// HM17 (#231). Its own fake model, so the questions here pick the new functions.
jest.mock("../src/services/assistantModel", () => {
  const picks = {
    "How much do I owe?": "my_debts",
    "How much am I owed?": "owed_to_me",
  };
  const calls = [];
  return {
    calls,
    async chooseFunction(question, tools) {
      calls.push({ question, tools });
      return picks[question] ? { name: picks[question], input: {} } : null;
    },
  };
});

// Same small fake Firestore as assistantApi.test.js.
jest.mock("../src/config/firebase", () => {
  const docs = {};
  return {
    docs,
    collection(name) {
      return {
        doc(id) {
          return {
            id,
            async get() {
              const data = docs[`${name}/${id}`];
              return { exists: data !== undefined, id, data: () => data };
            },
          };
        },
        where(field, _op, value) {
          return {
            async get() {
              const found = Object.entries(docs)
                .filter(([key, data]) => key.startsWith(`${name}/`) && data[field] === value)
                .map(([key, data]) => ({ id: key.slice(name.length + 1), data: () => data }));
              return { empty: found.length === 0, docs: found };
            },
          };
        },
      };
    },
  };
});

const app = require("../src/app");
const db = require("../src/config/firebase");
const fakeModel = require("../src/services/assistantModel");

const PATH = "/api/households/houseA/assistant";
const OWE = "How much do I owe?";
const OWED = "How much am I owed?";

function expense(id, payerId, shares) {
  db.docs[`expenses/${id}`] = {
    householdId: "houseA",
    amountCents: shares.reduce((sum, [, cents]) => sum + cents, 0),
    payerId,
    category: "Groceries",
    date: "2026-11-15",
    shares: shares.map(([userId, amountCents]) => ({ userId, amountCents })),
  };
}

function seed() {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex", "sam", "pat"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["users/alex"] = { username: "Alex" };
  db.docs["users/sam"] = { username: "Sam" };
  db.docs["users/pat"] = { username: "Pat" };
}

function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    const users = { "alex-token": "alex", "sam-token": "sam", "pat-token": "pat" };
    if (users[token]) return { uid: users[token] };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

function askAs(token, question) {
  return request(app).post(PATH).set("Authorization", `Bearer ${token}`).send({ question });
}

describe("assistant balance functions (HM17, #231)", () => {
  beforeEach(() => {
    authenticate();
    seed();
    fakeModel.calls.length = 0;
  });

  it("HM17 test 1: tells a user who owes $30 that they owe $30", async () => {
    expense("e1", "alex", [["alex", 3000], ["sam", 3000]]);

    const res = await askAs("sam-token", OWE);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      answer: "You owe Alex $30.00 directly. Your net balance is -$30.00, so you owe $30.00 overall.",
    });
  });

  it("HM17 test 2: tells a user who is owed $25 that they are owed $25", async () => {
    expense("e1", "alex", [["alex", 2500], ["sam", 2500]]);

    const res = await askAs("alex-token", OWED);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      answer: "Sam owes you $25.00 directly. Your net balance is $25.00, so the household owes you $25.00 overall.",
    });
  });

  it("gives the direct debts and the net balance separately when they are different", async () => {
    // sam owes alex $30, pat owes sam $10: sam's direct debt is $30, net is -$20
    expense("e1", "alex", [["alex", 3000], ["sam", 3000]]);
    expense("e2", "sam", [["sam", 1000], ["pat", 1000]]);

    const owe = await askAs("sam-token", OWE);
    const owed = await askAs("sam-token", OWED);

    expect(owe.body.answer).toBe("You owe Alex $30.00 directly. Your net balance is -$20.00, so you owe $20.00 overall.");
    expect(owed.body.answer).toBe("Pat owes you $10.00 directly. Your net balance is -$20.00, so you owe $20.00 overall.");
  });

  it("lists every member the user owes directly", async () => {
    expense("e1", "alex", [["alex", 3000], ["pat", 3000]]);
    expense("e2", "sam", [["sam", 500], ["pat", 500]]);

    const res = await askAs("pat-token", OWE);

    expect(res.body.answer).toBe("You owe Alex $30.00 and Sam $5.00 directly. Your net balance is -$35.00, so you owe $35.00 overall.");
  });

  it("says so plainly when there are no debts either way", async () => {
    const owe = await askAs("sam-token", OWE);
    const owed = await askAs("sam-token", OWED);

    expect(owe.body.answer).toBe("You don't owe anyone directly. Your net balance is $0.00, so you are all settled up.");
    expect(owed.body.answer).toBe("Nobody owes you anything directly. Your net balance is $0.00, so you are all settled up.");
  });

  it("counts recorded payments, so sam owes nothing after paying alex $30", async () => {
    expense("e1", "alex", [["alex", 3000], ["sam", 3000]]);
    db.docs["settlements/s1"] = { householdId: "houseA", payerId: "sam", receiverId: "alex", amountCents: 3000, date: "2026-11-30" };

    const res = await askAs("sam-token", OWE);

    expect(res.body.answer).toBe("You don't owe anyone directly. Your net balance is $0.00, so you are all settled up.");
  });

  it("matches the amounts on the debts and owed-to-me screens", async () => {
    expense("e1", "alex", [["alex", 3000], ["sam", 3000]]);
    expense("e2", "sam", [["sam", 1000], ["alex", 1000]]);

    const debts = await request(app).get("/api/households/houseA/debts").set("Authorization", "Bearer sam-token");
    const owedToMe = await request(app).get("/api/households/houseA/owed-to-me").set("Authorization", "Bearer alex-token");
    const owe = await askAs("sam-token", OWE);
    const owed = await askAs("alex-token", OWED);

    expect(debts.body.debts).toEqual([expect.objectContaining({ fromUserId: "sam", toUserId: "alex", amountCents: 2000 })]);
    expect(owedToMe.body.totalCents).toBe(2000);
    expect(owe.body.answer).toContain("You owe Alex $20.00 directly.");
    expect(owed.body.answer).toContain("Sam owes you $20.00 directly.");
  });

  it("falls back to the user id when a member has no username", async () => {
    delete db.docs["users/alex"];
    expense("e1", "alex", [["alex", 3000], ["sam", 3000]]);

    const res = await askAs("sam-token", OWE);

    expect(res.body.answer).toContain("You owe alex $30.00 directly.");
  });

  it("sends the model the new functions but no household or user data", async () => {
    await askAs("sam-token", OWE);

    expect(fakeModel.calls).toHaveLength(1);
    const names = fakeModel.calls[0].tools.map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(["my_debts", "owed_to_me"]));
    expect(JSON.stringify(fakeModel.calls[0].tools)).not.toMatch(/houseA|alex|sam|pat|Apartment/i);
  });
});
