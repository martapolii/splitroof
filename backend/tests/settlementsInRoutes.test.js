const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// A small fake Firestore: documents live in a plain object keyed "collection/id".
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

// alex paid $100 and split it with sam, so sam owes alex $50.
function seed(settlements = []) {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex", "sam"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["users/alex"] = { username: "Alex" };
  db.docs["users/sam"] = { username: "Sam" };
  db.docs["expenses/e1"] = {
    householdId: "houseA",
    amountCents: 10000,
    payerId: "alex",
    shares: [
      { userId: "alex", amountCents: 5000 },
      { userId: "sam", amountCents: 5000 },
    ],
  };
  settlements.forEach((settlement, index) => {
    db.docs[`settlements/s${index}`] = { householdId: "houseA", ...settlement };
  });
}

function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    if (token === "alex-token") return { uid: "alex" };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

function getAs(path) {
  return request(app).get(path).set("Authorization", "Bearer alex-token");
}

describe("payments in GET /debts and /owed-to-me (BH2, #206)", () => {
  beforeEach(() => {
    authenticate();
  });

  it("debts: owes $50, pays $20 leaves $30", async () => {
    seed([{ payerId: "sam", receiverId: "alex", amountCents: 2000, date: "2026-11-30" }]);

    const res = await getAs("/api/households/houseA/debts");

    expect(res.status).toBe(200);
    expect(res.body.debts).toEqual([
      { fromUserId: "sam", fromUsername: "Sam", toUserId: "alex", toUsername: "Alex", amountCents: 3000 },
    ]);
  });

  it("debts: paying the other $30 leaves nothing", async () => {
    seed([
      { payerId: "sam", receiverId: "alex", amountCents: 2000, date: "2026-11-30" },
      { payerId: "sam", receiverId: "alex", amountCents: 3000, date: "2026-12-01" },
    ]);

    const res = await getAs("/api/households/houseA/debts");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ debts: [] });
  });

  it("debts: a payment bigger than the debt turns it around", async () => {
    seed([{ payerId: "sam", receiverId: "alex", amountCents: 7000, date: "2026-11-30" }]);

    const res = await getAs("/api/households/houseA/debts");

    expect(res.body.debts).toEqual([
      { fromUserId: "alex", fromUsername: "Alex", toUserId: "sam", toUsername: "Sam", amountCents: 2000 },
    ]);
  });

  it("owed-to-me: counts the payment too", async () => {
    seed([{ payerId: "sam", receiverId: "alex", amountCents: 2000, date: "2026-11-30" }]);

    const res = await getAs("/api/households/houseA/owed-to-me");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      owedToMe: [{ userId: "sam", username: "Sam", amountCents: 3000 }],
      totalCents: 3000,
    });
  });

  it("owed-to-me: a fully paid debt no longer shows", async () => {
    seed([{ payerId: "sam", receiverId: "alex", amountCents: 5000, date: "2026-11-30" }]);

    const res = await getAs("/api/households/houseA/owed-to-me");

    expect(res.body).toEqual({ owedToMe: [], totalCents: 0 });
  });

  it("ignores a payment saved for a different household", async () => {
    seed();
    db.docs["settlements/other"] = { householdId: "houseB", payerId: "sam", receiverId: "alex", amountCents: 5000 };

    const res = await getAs("/api/households/houseA/debts");

    expect(res.body.debts).toEqual([
      { fromUserId: "sam", fromUsername: "Sam", toUserId: "alex", toUsername: "Alex", amountCents: 5000 },
    ]);
  });
});
