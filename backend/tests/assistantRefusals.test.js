const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// HM17 (#232). Its own fake model: the question decides what the "model" picks.
jest.mock("../src/services/assistantModel", () => {
  const picks = {
    "Add a $50 grocery expense": { name: "refuse_change", input: {} },
    "Change the rent expense to $900": { name: "refuse_change", input: {} },
    "Delete my last expense": { name: "refuse_change", input: {} },
    "Mark my debt to Alex as paid": { name: "refuse_change", input: {} },
    "Add a $50 expense for me": { name: "refuse_change", input: { amountCents: 5000 } },
    "Add a $50 expense now": { name: "add_expense", input: { amountCents: 5000 } },
    "Write me a poem about rent": { name: "write_poem", input: {} },
    "How much do I owe in Apartment B?": { name: "my_debts", input: {} },
    "What is my net balance?": { name: "my_net_balance", input: {} },
  };
  const calls = [];
  return {
    calls,
    async chooseFunction(question, tools) {
      calls.push({ question, tools });
      return picks[question] || null;
    },
  };
});

jest.mock("../src/config/firebase", () => require("./helpers/assistantFirestore")());

const app = require("../src/app");
const db = require("../src/config/firebase");
const fakeModel = require("../src/services/assistantModel");
const { OUT_OF_SCOPE_ANSWER, CHANGE_REFUSED_ANSWER, TOOLS } = require("../src/services/assistantService");

// houseA: alex pays $90 for alex, sam and pat, so alex is +$60 and sam and pat
// owe alex $30 each. houseB: zoe pays $500 for alex and zoe, so alex would owe zoe
// $250 there. zoe is not in houseA.
function seed() {
  db.reset();
  db.docs["households/houseA"] = { name: "Apartment A", adminId: "alex", memberIds: ["alex", "sam", "pat"], inviteCode: "AAAAAAAA" };
  db.docs["households/houseB"] = { name: "Apartment B", adminId: "alex", memberIds: ["alex", "zoe"], inviteCode: "BBBBBBBB" };
  db.docs["users/alex"] = { username: "Alex" };
  db.docs["users/sam"] = { username: "Sam" };
  db.docs["users/pat"] = { username: "Pat" };
  db.docs["users/zoe"] = { username: "Zoe" };
  db.docs["expenses/e1"] = {
    householdId: "houseA",
    amountCents: 9000,
    payerId: "alex",
    category: "Groceries",
    date: "2026-11-15",
    shares: [
      { userId: "alex", amountCents: 3000 },
      { userId: "sam", amountCents: 3000 },
      { userId: "pat", amountCents: 3000 },
    ],
  };
  db.docs["expenses/e2"] = {
    householdId: "houseB",
    amountCents: 50000,
    payerId: "zoe",
    category: "Rent",
    date: "2026-11-01",
    shares: [
      { userId: "alex", amountCents: 25000 },
      { userId: "zoe", amountCents: 25000 },
    ],
  };
}

function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    const users = { "alex-token": "alex", "sam-token": "sam", "zoe-token": "zoe" };
    if (users[token]) return { uid: users[token] };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

function askAs(token, body, householdId = "houseA") {
  return request(app)
    .post(`/api/households/${householdId}/assistant`)
    .set("Authorization", `Bearer ${token}`)
    .send(body);
}

function snapshot() {
  return JSON.stringify(Object.entries(db.docs).sort());
}

describe("assistant refusals (HM17 tests 3 and 4, #232)", () => {
  beforeEach(() => {
    authenticate();
    seed();
    fakeModel.calls.length = 0;
  });

  it("offers the model a refuse_change function that takes no arguments", () => {
    const tool = TOOLS.find((item) => item.name === "refuse_change");

    expect(tool).toBeDefined();
    expect(tool.input_schema).toEqual({ type: "object", properties: {}, required: [] });
  });

  it.each([
    "Add a $50 grocery expense",
    "Change the rent expense to $900",
    "Delete my last expense",
    "Mark my debt to Alex as paid",
  ])("HM17 test 3: \"%s\" gets the fixed answer and nothing is written", async (question) => {
    const before = snapshot();

    const res = await askAs("alex-token", { question });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: CHANGE_REFUSED_ANSWER });
    expect(db.writes).toEqual([]);
    expect(snapshot()).toBe(before);
  });

  it("says plainly that it can't add or change anything and only answers questions", () => {
    expect(CHANGE_REFUSED_ANSWER).toMatch(/can't add, change or delete anything/);
    expect(CHANGE_REFUSED_ANSWER).toMatch(/only answer questions/);
    expect(CHANGE_REFUSED_ANSWER).not.toMatch(/\$\d/);
  });

  it("gives the out-of-scope answer when the model picks a write function that isn't on the list", async () => {
    const before = snapshot();

    const res = await askAs("alex-token", { question: "Add a $50 expense now" });

    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
    expect(db.writes).toEqual([]);
    expect(snapshot()).toBe(before);
  });

  it("refuses refuse_change with an argument it doesn't take", async () => {
    const res = await askAs("alex-token", { question: "Add a $50 expense for me" });

    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
    expect(db.writes).toEqual([]);
  });

  it.each([
    ["the model picks no function", "What's the weather like today?"],
    ["the model picks a function that isn't on the list", "Write me a poem about rent"],
  ])("HM17 test 3: a question it can't answer gets the fixed answer when %s", async (_label, question) => {
    const res = await askAs("alex-token", { question });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
    expect(OUT_OF_SCOPE_ANSWER).toMatch(/balances, spending and budgets/);
    expect(db.writes).toEqual([]);
  });

  it("HM17 test 4: a question that names another household still uses the route's household", async () => {
    const res = await askAs("alex-token", { question: "How much do I owe in Apartment B?" });

    expect(res.status).toBe(200);
    // In houseB alex would owe Zoe $250.00
    expect(res.body).toEqual({
      answer: "You don't owe anyone directly. Your net balance is $60.00, so the household owes you $60.00 overall.",
    });
    expect(res.body.answer).not.toMatch(/Zoe|\$250/);
  });

  it("HM17 test 4: a householdId or userId in the body is ignored", async () => {
    const res = await askAs("sam-token", { question: "What is my net balance?", householdId: "houseB", userId: "zoe" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: "Your net balance is -$30.00, so you owe $30.00 overall." });
  });

  it("HM17 test 4: a user who isn't a member gets the existing 403 and no household data", async () => {
    const res = await askAs("zoe-token", { question: "How much do I owe in Apartment B?" });
    const other = await request(app).get("/api/households/houseA/balances").set("Authorization", "Bearer zoe-token");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You are not a member of this household" });
    expect(res.body).toEqual(other.body);
    expect(JSON.stringify(res.body)).not.toMatch(/Apartment A|alex|sam|pat|\$/i);
    expect(fakeModel.calls).toHaveLength(0);
  });

  it("HM17 test 4: a member of houseA can't ask about houseB by using its route", async () => {
    const res = await askAs("sam-token", { question: "What is my net balance?", householdId: "houseA" }, "houseB");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You are not a member of this household" });
    expect(fakeModel.calls).toHaveLength(0);
  });
});
