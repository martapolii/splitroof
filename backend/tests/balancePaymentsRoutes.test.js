const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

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

// Fills the fake database before each test: one household with three members and
// one expense. alex (A) pays $90 for alex, sam (B) and pat (C), so before any
// payment the balances are A +$60, B -$30, C -$30. Pass in settlements (payments)
// to add them to the household.
function seed(settlements = []) {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex", "sam", "pat"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["users/alex"] = { username: "Alex", currentHouseholdId: "houseA" };
  db.docs["users/sam"] = { username: "Sam", currentHouseholdId: "houseA" };
  db.docs["users/pat"] = { username: "Pat", currentHouseholdId: "houseA" };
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
  settlements.forEach((settlement, index) => {
    db.docs[`settlements/s${index}`] = { householdId: "houseA", ...settlement };
  });
}

// Fake sign-in: the token "alex-token" means the user alex, "sam-token" means sam.
// Any other token is rejected, like a real bad Firebase token.
function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    if (token === "alex-token") return { uid: "alex" };
    if (token === "sam-token") return { uid: "sam" };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

// Sends a GET request as a signed-in user.
function getAs(token, path) {
  return request(app).get(path).set("Authorization", `Bearer ${token}`);
}

// BH2 (#205): the balance screens (GET /balances) and the dashboard (GET /current)
// must count recorded payments. Amounts are in cents ($20 = 2000).
describe("payments in GET /balances and the dashboard (BH2, #205)", () => {
  beforeEach(() => {
    authenticate();
  });

  // The "Done when" for #205 (HA6 test 2 in #59), checked through the real API route.
  it("balances: A pays $90, then B pays A $20, gives A +$40, B -$10 and C -$30", async () => {
    seed([{ payerId: "sam", receiverId: "alex", amountCents: 2000, date: "2026-11-30" }]);

    const res = await getAs("alex-token", "/api/households/houseA/balances");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { userId: "alex", balanceCents: 4000 },
      { userId: "sam", balanceCents: -1000 },
      { userId: "pat", balanceCents: -3000 },
    ]);
    // Money only moves between people, so the total must stay $0.
    expect(res.body.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
  });

  // Until the settlement API (#84) saves payments, there are none, so nothing changes.
  it("balances: stay the same when no payments are saved", async () => {
    seed();

    const res = await getAs("alex-token", "/api/households/houseA/balances");

    expect(res.body).toEqual([
      { userId: "alex", balanceCents: 6000 },
      { userId: "sam", balanceCents: -3000 },
      { userId: "pat", balanceCents: -3000 },
    ]);
  });

  // The dashboard only shows the signed-in user's own balance, so check two users.
  it("dashboard: shows the signed-in user's balance after the payment", async () => {
    seed([{ payerId: "sam", receiverId: "alex", amountCents: 2000, date: "2026-11-30" }]);

    const alex = await getAs("alex-token", "/api/households/current");
    const sam = await getAs("sam-token", "/api/households/current");

    expect(alex.status).toBe(200);
    expect(alex.body.balanceCents).toBe(4000);
    expect(sam.body.balanceCents).toBe(-1000);
  });

  // Payments are looked up by householdId, so another household's payment must not count.
  it("ignores a payment saved for a different household", async () => {
    seed();
    db.docs["settlements/other"] = { householdId: "houseB", payerId: "sam", receiverId: "alex", amountCents: 2000 };

    const res = await getAs("alex-token", "/api/households/houseA/balances");

    expect(res.body[0]).toEqual({ userId: "alex", balanceCents: 6000 });
  });
});
