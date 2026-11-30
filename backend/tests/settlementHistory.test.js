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

// Amounts are in cents ($50 = 5000). alex paid $100 and split it with sam,
// so sam owes alex $50 before any payment.
const alexPaid100 = {
  householdId: "houseA",
  amountCents: 10000,
  payerId: "alex",
  shares: [
    { userId: "alex", amountCents: 5000 },
    { userId: "sam", amountCents: 5000 },
  ],
};

function seed(expenses = [alexPaid100]) {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex", "sam", "pat"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["households/houseB"] = {
    name: "Apartment B",
    adminId: "zed",
    memberIds: ["zed"],
    inviteCode: "BBBBBBBB",
  };
  db.docs["users/alex"] = { username: "Alex" };
  db.docs["users/sam"] = { username: "Sam" };
  db.docs["users/pat"] = { username: "Pat" };
  expenses.forEach((expense, index) => {
    db.docs[`expenses/e${index}`] = expense;
  });
}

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

const SETTLEMENTS = "/api/households/houseA/settlements";

function record(saved) {
  return {
    id: saved.body.id,
    householdId: "houseA",
    date: saved.body.date,
    payerId: saved.body.payerId,
    payerUsername: "Sam",
    receiverId: saved.body.receiverId,
    receiverUsername: saved.body.receiverId === "alex" ? "Alex" : "Pat",
    amountCents: saved.body.amountCents,
  };
}

// The household's settlement records, newest first, including a payment that
// covers only part of what is owed.
describe("GET /api/households/:householdId/settlements", () => {
  beforeEach(() => {
    seed();
    authenticate();
  });

  it("returns a full payment and a partial payment, newest first, with who paid and who received", async () => {
    // sam owes alex $50 from the shared expense, and owes pat $50 outright.
    seed([
      alexPaid100,
      {
        householdId: "houseA",
        amountCents: 5000,
        payerId: "pat",
        shares: [{ userId: "sam", amountCents: 5000 }],
      },
    ]);

    const before = await getAs("alex-token", SETTLEMENTS);
    expect(before.status).toBe(200);
    expect(before.body).toEqual([]);

    // $20 of the $50 sam owes alex. The rest of that debt is still open.
    const partial = await postAs("sam-token", SETTLEMENTS, {
      receiverId: "alex",
      amountCents: 2000,
      date: "2026-11-10",
    });
    expect(partial.status).toBe(201);

    // A payment saved after the first read is there on the next request.
    const afterPartial = await getAs("sam-token", SETTLEMENTS);
    expect(afterPartial.body).toEqual([record(partial)]);

    // $50 pays pat in full.
    const full = await postAs("sam-token", SETTLEMENTS, {
      receiverId: "pat",
      amountCents: 5000,
      date: "2026-11-28",
    });
    expect(full.status).toBe(201);

    const listed = await getAs("alex-token", SETTLEMENTS);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([record(full), record(partial)]);
  });

  it("leaves out payments from another household", async () => {
    db.docs["settlements/elsewhere"] = {
      householdId: "houseB",
      date: "2026-11-29",
      payerId: "zed",
      receiverId: "alex",
      amountCents: 100,
    };
    const ours = await postAs("sam-token", SETTLEMENTS, {
      receiverId: "alex",
      amountCents: 2000,
      date: "2026-11-01",
    });

    const listed = await getAs("sam-token", SETTLEMENTS);

    expect(listed.body).toEqual([record(ours)]);
  });

  it("returns 401 without a token", async () => {
    const res = await request(app).get(SETTLEMENTS);

    expect(res.status).toBe(401);
  });

  it("returns 403 for someone who is not in the household", async () => {
    const res = await getAs("zed-token", SETTLEMENTS);

    expect(res.status).toBe(403);
  });
});
