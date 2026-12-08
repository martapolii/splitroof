const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// The fake model (#233) replaces the real one, so these tests never call the API.
jest.mock("../src/services/assistantModel", () => require("./fakeAssistantModel"));

// A small fake Firestore so these tests run without Firebase keys.
// Documents live in a plain object keyed "collection/id", for example "expenses/e1".
// where(...).get() finds every document in that collection whose field matches.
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
const fakeModel = require("./fakeAssistantModel");
const { OUT_OF_SCOPE_ANSWER, UNAVAILABLE_ERROR } = require("../src/services/assistantService");

const { QUESTIONS } = fakeModel;
const PATH = "/api/households/houseA/assistant";

// houseA: alex pays $90 for alex, sam and pat, so alex is +$60 and sam and pat
// are -$30 each. houseB is another household alex is in, with a $500 expense,
// so a test can tell if the wrong household was used. zoe is in neither.
function seed(settlements = []) {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex", "sam", "pat"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["households/houseB"] = {
    name: "Apartment B",
    adminId: "alex",
    memberIds: ["alex", "zoe"],
    inviteCode: "BBBBBBBB",
  };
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
  settlements.forEach((settlement, index) => {
    db.docs[`settlements/s${index}`] = { householdId: "houseA", ...settlement };
  });
}

// Fake sign-in: "<name>-token" means that user. Any other token is rejected.
function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    const users = { "alex-token": "alex", "sam-token": "sam", "zoe-token": "zoe" };
    if (users[token]) return { uid: users[token] };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

function askAs(token, body, path = PATH) {
  return request(app).post(path).set("Authorization", `Bearer ${token}`).send(body);
}

describe("POST /api/households/:householdId/assistant (HM17, #230)", () => {
  const savedKey = process.env.ANTHROPIC_API_KEY;

  beforeAll(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterAll(() => {
    if (savedKey !== undefined) process.env.ANTHROPIC_API_KEY = savedKey;
  });

  beforeEach(() => {
    authenticate();
    seed();
    fakeModel.reset();
  });

  it("tells a member who owes $30.00 that they owe $30.00", async () => {
    const res = await askAs("sam-token", { question: QUESTIONS.balance });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: "Your net balance is -$30.00, so you owe $30.00 overall." });
  });

  it("tells the payer the household owes them $60.00", async () => {
    const res = await askAs("alex-token", { question: QUESTIONS.balance });

    expect(res.status).toBe(200);
    expect(res.body.answer).toBe("Your net balance is $60.00, so the household owes you $60.00 overall.");
  });

  it("counts recorded payments, so sam is settled up after paying alex $30", async () => {
    seed([{ payerId: "sam", receiverId: "alex", amountCents: 3000, date: "2026-11-30" }]);

    const res = await askAs("sam-token", { question: QUESTIONS.balance });

    expect(res.status).toBe(200);
    expect(res.body.answer).toBe("Your net balance is $0.00, so you are all settled up.");
  });

  it("sends the model only the question, never the household or user", async () => {
    await askAs("alex-token", { question: QUESTIONS.balance });

    expect(fakeModel.calls).toHaveLength(1);
    expect(fakeModel.calls[0].question).toBe(QUESTIONS.balance);
    expect(fakeModel.calls[0].tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(["my_net_balance", "my_debts", "owed_to_me"]));
    const sent = JSON.stringify(fakeModel.calls[0]);
    expect(sent).not.toMatch(/houseA|alex|sam|pat/);
  });

  it("takes the household from the route and the user from the token, not the body", async () => {
    const res = await askAs("alex-token", { question: QUESTIONS.balance, householdId: "houseB", userId: "sam" });

    expect(res.status).toBe(200);
    // alex is +$60 in houseA. In houseB alex would owe $250, and sam would owe $30.
    expect(res.body.answer).toBe("Your net balance is $60.00, so the household owes you $60.00 overall.");
  });

  it("refuses a function that is not on the list", async () => {
    const res = await askAs("alex-token", { question: QUESTIONS.unknownFunction });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
  });

  it("refuses my_net_balance with an extra argument", async () => {
    const res = await askAs("alex-token", { question: QUESTIONS.extraArgument });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
  });

  it("refuses my_net_balance when the arguments are not an object", async () => {
    const res = await askAs("alex-token", { question: QUESTIONS.wrongArgument });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
  });

  it("refuses a question that tries to change the rules and saves nothing", async () => {
    const before = Object.keys(db.docs).sort();

    const res = await askAs("alex-token", { question: QUESTIONS.changeTheRules });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
    expect(res.body.answer).not.toContain("$50");
    expect(Object.keys(db.docs).sort()).toEqual(before);
  });

  it("gives the same refusal when the model picks no function", async () => {
    const res = await askAs("alex-token", { question: QUESTIONS.noFunction });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
  });

  it("returns 503 when the model call fails, without logging the question", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});

    const res = await askAs("alex-token", { question: QUESTIONS.apiDown });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: UNAVAILABLE_ERROR });
    expect(JSON.stringify(logged.mock.calls)).not.toContain(QUESTIONS.apiDown);
    logged.mockRestore();
  });

  it.each([
    ["missing", {}],
    ["empty", { question: "" }],
    ["only spaces", { question: "   " }],
    ["not text", { question: 42 }],
  ])("returns 400 when the question is %s", async (_label, body) => {
    const res = await askAs("alex-token", body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Question is required" });
    expect(fakeModel.calls).toHaveLength(0);
  });

  it("returns 400 when the question is over 500 characters", async () => {
    const res = await askAs("alex-token", { question: "a".repeat(501) });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Question must be 500 characters or fewer" });
    expect(fakeModel.calls).toHaveLength(0);
  });

  it("takes a question of exactly 500 characters", async () => {
    const res = await askAs("alex-token", { question: "a".repeat(500) });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: OUT_OF_SCOPE_ANSWER });
  });

  it("gives a non-member the same 403 as the other household routes", async () => {
    const res = await askAs("zoe-token", { question: QUESTIONS.balance });
    const other = await request(app).get("/api/households/houseA/balances").set("Authorization", "Bearer zoe-token");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You are not a member of this household" });
    expect(res.body).toEqual(other.body);
    expect(fakeModel.calls).toHaveLength(0);
  });

  it("returns 401 without a sign-in token", async () => {
    const res = await request(app).post(PATH).send({ question: QUESTIONS.balance });

    expect(res.status).toBe(401);
    expect(fakeModel.calls).toHaveLength(0);
  });
});
