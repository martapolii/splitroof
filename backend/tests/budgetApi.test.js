const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// Documents live in a plain object keyed "collection/id". where() matches one field.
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
            async update(partial) {
              docs[key] = { ...docs[key], ...partial };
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

const BUDGETS = "/api/households/houseA/budgets";
const GROCERIES_200 = {
  category: "Groceries",
  month: "2026-11",
  limitCents: 20000,
};

function seed() {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex", "sam"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["users/alex"] = { username: "Alex" };
  db.docs["users/sam"] = { username: "Sam" };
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

function postAs(token, body) {
  return request(app).post(BUDGETS).set("Authorization", `Bearer ${token}`).send(body);
}

function budgetKeys() {
  return Object.keys(db.docs).filter((key) => key.startsWith("budgets/"));
}

// HM13 (#63): any member can save and change a budget, not only the Household Admin.
describe("POST and GET /budgets (HM13, #63)", () => {
  beforeEach(() => {
    seed();
    authenticate();
  });

  // HM13 test 1 in #63: a regular member saves a $200 Groceries budget.
  it("lets a regular member save a $200 Groceries budget", async () => {
    const saved = await postAs("sam-token", GROCERIES_200);

    expect(saved.status).toBe(201);
    expect(saved.body).toEqual({
      id: expect.any(String),
      householdId: "houseA",
      category: "Groceries",
      month: "2026-11",
      limitCents: 20000,
    });
    expect(db.docs[`budgets/${saved.body.id}`]).toEqual({
      householdId: "houseA",
      category: "Groceries",
      month: "2026-11",
      limitCents: 20000,
    });

    const listed = await request(app)
      .get(BUDGETS)
      .set("Authorization", `Bearer sam-token`);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([saved.body]);
  });

  // HM13 test 3 in #63: the Household Admin can save a $200 Groceries budget too.
  it("lets the Household Admin save a $200 Groceries budget", async () => {
    const saved = await postAs("alex-token", GROCERIES_200);

    expect(saved.status).toBe(201);
    expect(saved.body).toMatchObject({
      householdId: "houseA",
      category: "Groceries",
      month: "2026-11",
      limitCents: 20000,
    });
    expect(db.docs[`budgets/${saved.body.id}`].limitCents).toBe(20000);

    const listed = await request(app)
      .get(`${BUDGETS}?month=2026-11`)
      .set("Authorization", "Bearer alex-token");
    expect(listed.status).toBe(200);
    expect(listed.body).toContainEqual(saved.body);
  });

  // HM13 test 2 in #63: changing Groceries from $200 to $250 saves the new limit.
  it("leaves one $250 Groceries budget after saving $200 and then $250", async () => {
    const created = await postAs("sam-token", GROCERIES_200);
    const changed = await postAs("sam-token", { ...GROCERIES_200, limitCents: 25000 });

    expect(changed.status).toBe(200);
    expect(changed.body.id).toBe(created.body.id);
    expect(changed.body.limitCents).toBe(25000);
    expect(budgetKeys()).toEqual([`budgets/${created.body.id}`]);
    expect(db.docs[`budgets/${created.body.id}`].limitCents).toBe(25000);
  });

  it("rejects a category outside the six default categories and saves nothing", async () => {
    const res = await postAs("sam-token", { ...GROCERIES_200, category: "Food" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Category is not one of the approved categories");
    expect(budgetKeys()).toEqual([]);
  });

  it("rejects a signed-in user who is not in the household", async () => {
    const res = await postAs("zed-token", GROCERIES_200);

    expect(res.status).toBe(403);
    expect(budgetKeys()).toEqual([]);
  });
});
