const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// A small fake Firestore so these tests run without Firebase keys.
// Documents live in a plain object keyed "collection/id", for example "settlements/gen_1".
// doc() with no id makes a new id, set() saves a document, and where(...).get()
// finds every document in that collection whose field matches.
jest.mock("../src/config/firebase", () => {
  const docs = {};
  let sequence = 1;
  return {
    docs,
    collection(name) {
      return {
        doc(id) {
          const docId = id || `gen_${sequence++}`;
          const key = `${name}/${docId}`;
          return {
            id: docId,
            async get() {
              const data = docs[key];
              return { exists: data !== undefined, id: docId, data: () => data };
            },
            async set(data) {
              docs[key] = { ...data };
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
  return request(app).post(path).set("Authorization", `Bearer ${token}`).send(body);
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
