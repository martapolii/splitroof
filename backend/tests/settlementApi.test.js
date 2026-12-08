const { randomUUID } = require("crypto");
const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

jest.mock("../src/config/firebase", () => require("./helpers/settlementFirestore")());

const app = require("../src/app");
const db = require("../src/config/firebase");

// Amounts are in cents ($50 = 5000). By default alex paid $100 and split it with sam,
// so sam owes alex $50. Pass your own expenses to start from a different situation.
const alexPaid100 = {
  householdId: "houseA",
  amountCents: 10000,
  payerId: "alex",
  shares: [
    { userId: "alex", amountCents: 5000 },
    { userId: "sam", amountCents: 5000 },
  ],
};

// Fills the fake database before each test: one household with three members
// (alex, sam and pat) and the expenses you pass in.
function seed(expenses = [alexPaid100]) {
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
  expenses.forEach((expense, index) => {
    db.docs[`expenses/e${index}`] = expense;
  });
}

// Fake sign-in: "alex-token" means the user alex, and so on.
// "zed-token" is a signed-in user who is not in the household.
function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    const users = { "alex-token": "alex", "sam-token": "sam", "zed-token": "zed" };
    if (users[token]) return { uid: users[token] };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

function getAs(token, path) {
  return request(app).get(path).set("Authorization", `Bearer ${token}`);
}

function postAs(token, path, body) {
  return request(app).post(path).set("Authorization", `Bearer ${token}`).send({ requestId: randomUUID(), expectedDirectCents: 5000, expectedSuggestedCents: 5000, ...body });
}

const OWED = "/api/households/houseA/amounts-owed";
const SETTLEMENTS = "/api/households/houseA/settlements";

// BH2 (#84): the settlement API saves a payment, and the amounts-owed route
// shows what is left of the debt.
describe("POST /settlements and GET /amounts-owed (BH2, #84)", () => {
  beforeEach(() => {
    seed();
    authenticate();
  });

  // BH2 test 1 in #61: save a $20 payment, then $30 is left on the $50 debt.
  it("saves a $20 payment and the route then shows $30 left on a $50 debt", async () => {
    const before = await getAs("sam-token", OWED);
    expect(before.body.iOwe).toEqual([{ userId: "alex", username: "Alex", amountCents: 5000 }]);

    const saved = await postAs("sam-token", SETTLEMENTS, {
      receiverId: "alex",
      amountCents: 2000,
      date: "2026-11-30",
    });
    expect(saved.status).toBe(201);
    expect(saved.body).toEqual({
      id: expect.any(String),
      householdId: "houseA",
      date: "2026-11-30",
      payerId: "sam",
      receiverId: "alex",
      amountCents: 2000,
    });
    // It is saved in the settlements collection, as in docs/data-model.md section 6.
    expect(db.docs[`settlements/${saved.body.id}`]).toEqual({
      householdId: "houseA",
      date: "2026-11-30",
      payerId: "sam",
      receiverId: "alex",
      amountCents: 2000,
    });

    const sam = await getAs("sam-token", OWED);
    expect(sam.status).toBe(200);
    expect(sam.body.iOwe).toEqual([{ userId: "alex", username: "Alex", amountCents: 3000 }]);
    expect(sam.body.totalIOweCents).toBe(3000);
    expect(sam.body.owedToMe).toEqual([]);
    expect(sam.body.payments).toEqual([{
      payerId: "sam",
      payerUsername: "Sam",
      receiverId: "alex",
      receiverUsername: "Alex",
      amountCents: 2000,
      date: "2026-11-30",
    }]);

    // The same debt seen from the other side.
    const alex = await getAs("alex-token", OWED);
    expect(alex.body.owedToMe).toEqual([{ userId: "sam", username: "Sam", amountCents: 3000 }]);
    expect(alex.body.totalOwedToMeCents).toBe(3000);
    expect(alex.body.iOwe).toEqual([]);
  });

  it("shows what I owe the other member when they paid", async () => {
    seed([{ ...alexPaid100, payerId: "sam" }]);

    const alex = await getAs("alex-token", OWED);

    expect(alex.body.iOwe).toEqual([{ userId: "sam", username: "Sam", amountCents: 5000 }]);
    expect(alex.body.owedToMe).toEqual([]);
  });

  it("only lists payments the signed-in member is part of", async () => {
    // A payment between sam and pat has nothing to do with alex.
    db.docs["settlements/other"] = {
      householdId: "houseA",
      date: "2026-11-29",
      payerId: "sam",
      receiverId: "pat",
      amountCents: 100,
    };

    const alex = await getAs("alex-token", OWED);

    expect(alex.body.payments).toEqual([]);
    expect(alex.body.owedToMe).toEqual([{ userId: "sam", username: "Sam", amountCents: 5000 }]);
  });

  // The payer is the signed-in member unless a payerId is sent (the rules for that
  // are in settlementRules.test.js, #207).
  it("uses the signed-in member as the payer when no payer is sent", async () => {
    const saved = await postAs("sam-token", SETTLEMENTS, { receiverId: "alex", amountCents: 500 });

    expect(saved.status).toBe(201);
    expect(saved.body.payerId).toBe("sam");
  });

  it("uses today's date when no date is sent", async () => {
    const saved = await postAs("sam-token", SETTLEMENTS, { receiverId: "alex", amountCents: 500 });

    expect(saved.status).toBe(201);
    expect(saved.body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  // Asked for in the review of #259: a payment must go to a different person
  // who is in the household. Paying yourself would break the balances for everyone
  // (the balance service refuses it), and a stranger would show up in the balances.
  it("returns 400 when you pay yourself and saves nothing", async () => {
    const res = await postAs("sam-token", SETTLEMENTS, { receiverId: "sam", amountCents: 500 });

    expect(res.status).toBe(400);
    expect(Object.keys(db.docs).filter((key) => key.startsWith("settlements/"))).toEqual([]);
  });

  it.each([
    ["someone who is not in the household", "zed"],
    ["a person who does not exist", "nobody"],
  ])("returns 400 when the receiver is %s and saves nothing", async (_name, receiverId) => {
    const res = await postAs("sam-token", SETTLEMENTS, { receiverId, amountCents: 500 });

    expect(res.status).toBe(400);
    expect(Object.keys(db.docs).filter((key) => key.startsWith("settlements/"))).toEqual([]);
  });

  it("still saves a payment to another member of the household", async () => {
    // sam owes pat $50 here, so sam can pay pat
    seed([{
      householdId: "houseA",
      amountCents: 10000,
      payerId: "pat",
      shares: [{ userId: "sam", amountCents: 5000 }, { userId: "pat", amountCents: 5000 }],
    }]);
    const res = await postAs("sam-token", SETTLEMENTS, { receiverId: "pat", amountCents: 500 });

    expect(res.status).toBe(201);
    expect(res.body.receiverId).toBe("pat");
  });

  // Basic checks. The other payment rules (who can record, the cap, the date) are in
  // settlementRules.test.js (#207).
  it.each([
    ["no receiver", { amountCents: 500 }],
    ["an amount of 0", { receiverId: "alex", amountCents: 0 }],
    ["part of a cent", { receiverId: "alex", amountCents: 10.5 }],
    ["dollars as text", { receiverId: "alex", amountCents: "20" }],
    ["a date that does not exist", { receiverId: "alex", amountCents: 500, date: "2026-02-31" }],
    ["a date in the wrong format", { receiverId: "alex", amountCents: 500, date: "30/11/2026" }],
  ])("returns 400 for %s and saves nothing", async (_name, body) => {
    const res = await postAs("sam-token", SETTLEMENTS, body);

    expect(res.status).toBe(400);
    expect(Object.keys(db.docs).filter((key) => key.startsWith("settlements/"))).toEqual([]);
  });

  it("returns 401 without a token on both routes", async () => {
    const owed = await request(app).get(OWED);
    const saved = await request(app).post(SETTLEMENTS).send({ receiverId: "alex", amountCents: 500 });

    expect(owed.status).toBe(401);
    expect(saved.status).toBe(401);
  });

  it("returns 403 for someone who is not in the household, on both routes", async () => {
    const owed = await getAs("zed-token", OWED);
    const saved = await postAs("zed-token", SETTLEMENTS, { receiverId: "alex", amountCents: 500 });

    expect(owed.status).toBe(403);
    expect(saved.status).toBe(403);
    expect(Object.keys(db.docs).filter((key) => key.startsWith("settlements/"))).toEqual([]);
  });
});

describe("settlement transactions (#208)", () => {
  const payment = {
    requestId: "first-click", receiverId: "alex", amountCents: 2000, date: "2026-11-30",
    expectedDirectCents: 5000, expectedSuggestedCents: 5000,
  };
  const post = body => request(app).post(SETTLEMENTS).set("Authorization", "Bearer sam-token").send(body);
  const count = () => Object.keys(db.docs).filter(key => key.startsWith("settlements/")).length;

  beforeEach(() => { seed(); authenticate(); });

  it("replays the first result on double submit, and a fresh ID allows a second payment", async () => {
    const [a, b] = await Promise.all([post(payment), post(payment)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body).toEqual(b.body);
    expect(count()).toBe(1);
    const next = await post({ ...payment, requestId: "second-payment", expectedDirectCents: 3000, expectedSuggestedCents: 3000 });
    expect(next.status).toBe(201);
    expect(next.body.id).not.toBe(a.body.id);
    expect(count()).toBe(2);
  });

  it("only saves one of two competing $40 payments against a $50 debt", async () => {
    const responses = await Promise.all(["left", "right"].map(requestId => post({ ...payment, requestId, amountCents: 4000 })));
    expect(responses.map(r => r.status).sort()).toEqual([201, 409]);
    expect(responses.find(r => r.status === 409).body.code).toBe("STALE_SETTLEMENT");
    expect(count()).toBe(1);
  });

  it("refuses a stale screen even when the partial amount still fits", async () => {
    const loaded = (await getAs("sam-token", OWED)).body;
    expect(loaded.iOwe[0].amountCents).toBe(5000);
    expect(loaded.suggestedPayments).toContainEqual({ payerId: "sam", receiverId: "alex", amountCents: 5000 });
    db.docs["expenses/later"] = alexPaid100;
    const result = await post(payment);
    expect(result.status).toBe(409);
    expect(result.body.error).toMatch(/amounts changed/i);
    expect(count()).toBe(0);
  });

  it("checks both amounts even if the direct debt still matches", async () => {
    const res = await post({ ...payment, expectedSuggestedCents: 0 });
    expect(res.status).toBe(409);
    expect(count()).toBe(0);
  });

  it("rejects reuse of an ID for a different payment", async () => {
    expect((await post(payment)).status).toBe(201);
    expect((await post({ ...payment, amountCents: 1000 })).status).toBe(409);
    expect(count()).toBe(1);
  });

  it.each(["requestId", "expectedDirectCents", "expectedSuggestedCents"])("requires %s", async field => {
    const res = await post({ ...payment, [field]: undefined });
    expect(res.status).toBe(400);
    expect(count()).toBe(0);
  });
});
