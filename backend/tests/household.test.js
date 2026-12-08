const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

jest.mock("../src/config/firebase", () => {
  const docs = {};
  const versions = {};
  let sequence = 1;

  function versionOf(key) {
    return versions[key] || 0;
  }

  function bump(key) {
    versions[key] = versionOf(key) + 1;
  }

  function writeDoc(key, data, options) {
    if (options && options.merge && docs[key]) {
      docs[key] = { ...docs[key], ...data };
    } else {
      docs[key] = { ...data };
    }
    bump(key);
  }

  function updateDoc(key, partial) {
    docs[key] = { ...docs[key], ...partial };
    bump(key);
  }

  function snapshotData(data) {
    if (!data) return data;
    return {
      ...data,
      memberIds: Array.isArray(data.memberIds) ? [...data.memberIds] : data.memberIds,
    };
  }

  function matches(name, field, value) {
    return Object.entries(docs)
      .filter(([key, data]) => key.startsWith(`${name}/`) && data[field] === value)
      .map(([key, data]) => ({
        id: key.slice(name.length + 1),
        refKey: key,
        data: () => data,
      }));
  }

  const api = {
    docs,
    versions,
    afterHouseholdRead: null,
    collection(name) {
      return {
        doc(id) {
          const docId = id || `generated_${sequence}`;
          if (!id) sequence += 1;
          const key = `${name}/${docId}`;
          return {
            id: docId,
            _key: key,
            async get() {
              const data = docs[key];
              return {
                exists: data !== undefined,
                id: docId,
                data: () => data,
              };
            },
            async set(data, options) {
              writeDoc(key, data, options);
            },
            async update(partial) {
              updateDoc(key, partial);
            },
          };
        },
        where(field, _op, value) {
          return {
            _collection: name,
            limit() {
              return this;
            },
            async get() {
              const found = matches(name, field, value);
              return { empty: found.length === 0, docs: found };
            },
          };
        },
      };
    },
    async runTransaction(updateFunction) {
      const maxAttempts = 5;
      let lastError;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const readVersions = new Map();
        const writes = [];
        let startedWriting = false;

        const transaction = {
          async get(target) {
            if (startedWriting) {
              throw new Error("Firestore transactions require all reads to be executed before all writes.");
            }
            const snap = await target.get();
            if (Array.isArray(snap.docs)) {
              const frozenDocs = snap.docs.map((doc) => {
                readVersions.set(doc.refKey, versionOf(doc.refKey));
                const frozen = snapshotData(doc.data());
                return { ...doc, data: () => frozen };
              });
              if (target._collection === "households" && typeof api.afterHouseholdRead === "function") {
                await api.afterHouseholdRead();
              }
              return { empty: frozenDocs.length === 0, docs: frozenDocs };
            }

            readVersions.set(target._key, versionOf(target._key));
            const frozen = snapshotData(snap.data());
            if (typeof target._key === "string" && target._key.startsWith("households/") && typeof api.afterHouseholdRead === "function") {
              await api.afterHouseholdRead();
            }
            return { ...snap, data: () => frozen };
          },
          update(ref, partial) {
            startedWriting = true;
            writes.push(() => updateDoc(ref._key, partial));
          },
          set(ref, data, options) {
            startedWriting = true;
            writes.push(() => writeDoc(ref._key, data, options));
          },
        };

        try {
          const result = await updateFunction(transaction);
          for (const [key, version] of readVersions) {
            if (versionOf(key) !== version) {
              const err = new Error("Transaction aborted due to contention");
              err.code = 10;
              throw err;
            }
          }
          writes.forEach((apply) => apply());
          return result;
        } catch (err) {
          if (err.code !== 10) throw err;
          lastError = err;
        }
      }
      throw lastError;
    },
  };

  return api;
});

const app = require("../src/app");
const db = require("../src/config/firebase");

const CODE_CHARS = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

function seed() {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  Object.keys(db.versions).forEach((key) => delete db.versions[key]);
  db.afterHouseholdRead = null;
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["households/houseB"] = {
    name: "Apartment B",
    adminId: "sam",
    memberIds: ["sam"],
    inviteCode: "BBBBBBBB",
  };
  db.docs["users/alex"] = {
    email: "alex@example.com",
    username: "Alex",
    currentHouseholdId: "houseA",
  };
  db.docs["users/sam"] = {
    email: "sam@example.com",
    username: "Sam",
    currentHouseholdId: "houseB",
  };
}

function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    if (token === "alex-token") return { uid: "alex" };
    if (token === "sam-token") return { uid: "sam" };
    if (token === "pat-token") return { uid: "pat" };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

describe("POST /api/households", () => {
  beforeEach(() => {
    seed();
    authenticate();
  });

  it("makes the creator the first member and the household admin", async () => {
    const res = await request(app)
      .post("/api/households")
      .set("Authorization", "Bearer pat-token")
      .send({ name: "  Cabin  " });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Cabin");
    expect(res.body.adminId).toBe("pat");
    expect(res.body.memberIds).toEqual(["pat"]);
    expect(res.body.inviteCode).toMatch(CODE_CHARS);

    const stored = db.docs[`households/${res.body.id}`];
    expect(stored).toEqual({
      name: "Cabin",
      adminId: "pat",
      memberIds: ["pat"],
      inviteCode: res.body.inviteCode,
    });
    expect(db.docs["users/pat"]).toEqual({ currentHouseholdId: res.body.id });
  });

  it("creates a second household and leaves the first one unchanged", async () => {
    const firstHousehold = { ...db.docs["households/houseA"], memberIds: ["alex"] };

    const res = await request(app)
      .post("/api/households")
      .set("Authorization", "Bearer alex-token")
      .send({ name: "Apartment C" });

    expect(res.status).toBe(201);
    expect(res.body.adminId).toBe("alex");
    expect(res.body.memberIds).toEqual(["alex"]);
    expect(res.body.id).not.toBe("houseA");
    expect(db.docs["households/houseA"]).toEqual(firstHousehold);
    expect(db.docs["users/alex"]).toEqual({
      email: "alex@example.com",
      username: "Alex",
      currentHouseholdId: res.body.id,
    });

    const previous = await request(app)
      .get("/api/households/houseA")
      .set("Authorization", "Bearer alex-token");
    expect(previous.status).toBe(200);

    const current = await request(app)
      .get(`/api/households/${res.body.id}`)
      .set("Authorization", "Bearer alex-token");
    expect(current.status).toBe(200);
  });

  it("returns 400 when the name is missing", async () => {
    const res = await request(app)
      .post("/api/households")
      .set("Authorization", "Bearer pat-token")
      .send({ name: "   " });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Household name is required" });
  });

  it("returns 401 when the token is missing", async () => {
    const res = await request(app).post("/api/households").send({ name: "Cabin" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Authentication token is missing" });
  });
});

describe("household membership", () => {
  beforeEach(() => {
    seed();
    authenticate();
  });

  it("refuses a member of another household", async () => {
    const res = await request(app)
      .get("/api/households/houseA")
      .set("Authorization", "Bearer sam-token");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You are not a member of this household" });
  });

  it("lets a member read their own household", async () => {
    const res = await request(app)
      .get("/api/households/houseA")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Apartment A");
    expect(res.body.memberIds).toEqual(["alex"]);
  });

  it("does not apply the membership check when creating a household", async () => {
    const res = await request(app)
      .post("/api/households")
      .set("Authorization", "Bearer pat-token")
      .send({ name: "Cabin" });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Cabin");
    expect(res.body.memberIds).toEqual(["pat"]);

    const read = await request(app)
      .get(`/api/households/${res.body.id}`)
      .set("Authorization", "Bearer pat-token");
    expect(read.status).toBe(200);
  });

  it("lets a member create another household without leaving the first", async () => {
    const created = await request(app)
      .post("/api/households")
      .set("Authorization", "Bearer alex-token")
      .send({ name: "Apartment C" });

    expect(created.status).toBe(201);
    expect(created.body.memberIds).toEqual(["alex"]);
    expect(created.body.adminId).toBe("alex");
    expect(db.docs["households/houseA"].memberIds).toEqual(["alex"]);
    expect(db.docs["users/alex"].currentHouseholdId).toBe(created.body.id);

    const previous = await request(app)
      .get("/api/households/houseA")
      .set("Authorization", "Bearer alex-token");
    expect(previous.status).toBe(200);

    const current = await request(app)
      .get(`/api/households/${created.body.id}`)
      .set("Authorization", "Bearer alex-token");
    expect(current.status).toBe(200);
  });

  it("does not apply the membership check when joining with a code", async () => {
    const blocked = await request(app)
      .get("/api/households/houseA")
      .set("Authorization", "Bearer pat-token");
    expect(blocked.status).toBe(403);

    const joined = await request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer pat-token")
      .send({ inviteCode: "AAAAAAAA" });

    expect(joined.status).toBe(200);
    expect(joined.body.id).toBe("houseA");
    expect(joined.body.memberIds).toEqual(["alex", "pat"]);

    const read = await request(app)
      .get("/api/households/houseA")
      .set("Authorization", "Bearer pat-token");
    expect(read.status).toBe(200);
  });

  it("lets a member join another household and keeps the previous membership", async () => {
    const joined = await request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer alex-token")
      .send({ inviteCode: "BBBBBBBB" });

    expect(joined.status).toBe(200);
    expect(joined.body.id).toBe("houseB");
    expect(joined.body.memberIds).toEqual(["sam", "alex"]);
    expect(db.docs["households/houseA"].memberIds).toEqual(["alex"]);
    expect(db.docs["users/alex"].currentHouseholdId).toBe("houseB");

    const previous = await request(app)
      .get("/api/households/houseA")
      .set("Authorization", "Bearer alex-token");
    expect(previous.status).toBe(200);
  });

  it("switches the current household when joining one the user already belongs to", async () => {
    db.docs["users/alex"].currentHouseholdId = "houseB";
    db.docs["households/houseB"].memberIds = ["sam", "alex"];

    const joined = await request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer alex-token")
      .send({ inviteCode: "AAAAAAAA" });

    expect(joined.status).toBe(200);
    expect(joined.body.memberIds).toEqual(["alex"]);
    expect(db.docs["users/alex"].currentHouseholdId).toBe("houseA");
    expect(db.docs["households/houseB"].memberIds).toEqual(["sam", "alex"]);
  });

  it("returns 404 for a wrong invite code and does not add the user", async () => {
    const res = await request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer pat-token")
      .send({ inviteCode: "ZZZZZZZZ" });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Invite code is not valid" });
    expect(db.docs["households/houseA"].memberIds).toEqual(["alex"]);
    expect(db.docs["households/houseB"].memberIds).toEqual(["sam"]);
    expect(db.docs["users/pat"]).toBeUndefined();
  });

  it("joins when the invite code uses different capitalization", async () => {
    const joined = await request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer pat-token")
      .send({ inviteCode: "aaaaaaaa" });

    expect(joined.status).toBe(200);
    expect(joined.body.id).toBe("houseA");
    expect(joined.body.memberIds).toEqual(["alex", "pat"]);
  });

  it("rejects a join when the household already has 6 members", async () => {
    db.docs["households/houseA"].memberIds = ["a", "b", "c", "d", "e", "f"];

    const res = await request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer pat-token")
      .send({ inviteCode: "AAAAAAAA" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "This household is full" });
    expect(db.docs["households/houseA"].memberIds).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(db.docs["users/pat"]).toBeUndefined();
  });

  it("keeps both members when two people join at the same time", async () => {
    let release;
    const firstRead = new Promise((resolve) => {
      db.afterHouseholdRead = () => {
        if (release) return undefined;
        return new Promise((done) => {
          release = done;
          resolve();
        });
      };
    });

    const patJoin = request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer pat-token")
      .send({ inviteCode: "AAAAAAAA" });
    // Supertest does not send the request until then() runs.
    patJoin.then(() => {}, () => {});

    await firstRead;
    const samJoin = await request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer sam-token")
      .send({ inviteCode: "AAAAAAAA" });
    release();
    const patJoined = await patJoin;

    expect(samJoin.status).toBe(200);
    expect(patJoined.status).toBe(200);
    expect(db.docs["households/houseA"].memberIds).toEqual(["alex", "sam", "pat"]);
    expect(db.docs["users/sam"].currentHouseholdId).toBe("houseA");
    expect(db.docs["users/pat"].currentHouseholdId).toBe("houseA");
    expect(db.docs["households/houseB"].memberIds).toEqual(["sam"]);
  });
});

describe("household routes require sign-in", () => {
  it("returns 401 for GET /api/households/current without a token", async () => {
    const res = await request(app).get("/api/households/current");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Authentication token is missing");
  });

  it("returns 401 for GET /api/households/:householdId with an invalid token", async () => {
    mockVerifyIdToken.mockRejectedValueOnce(Object.assign(new Error("Invalid token"), { code: "auth/argument-error" }));

    const res = await request(app)
      .get("/api/households/houseA")
      .set("Authorization", "Bearer invalid-token");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Authentication token is invalid");
  });
});

// Verify category saves, admin access, and duplicate checks ( #246 )
describe("POST /api/households/:householdId/categories", () => {
  const url = "/api/households/houseA/categories";

  beforeEach(() => {
    seed();
    authenticate();
  });

  it("lets the Household Admin save Pets on their household", async () => {
    const res = await request(app)
      .post(url)
      .set("Authorization", "Bearer alex-token")
      .send({ name: "  Pets  " });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ customCategories: ["Pets"] });
    expect(db.docs["households/houseA"].customCategories).toEqual(["Pets"]);
    expect(db.docs["households/houseB"].customCategories).toBeUndefined();
  });

  it("refuses a regular member of the same household", async () => {
    db.docs["households/houseA"].memberIds.push("pat");

    const res = await request(app)
      .post(url)
      .set("Authorization", "Bearer pat-token")
      .send({ name: "Pets" });

    expect(res.status).toBe(403);
    expect(db.docs["households/houseA"].customCategories).toBeUndefined();
  });

  it("refuses a custom category with different capitalization", async () => {
    db.docs["households/houseA"].customCategories = ["Pets"];

    const res = await request(app)
      .post(url)
      .set("Authorization", "Bearer alex-token")
      .send({ name: "  pETS  " });

    expect(res.status).toBe(409);
    expect(db.docs["households/houseA"].customCategories).toEqual(["Pets"]);
  });

  it("refuses a default category with different capitalization", async () => {
    const res = await request(app)
      .post(url)
      .set("Authorization", "Bearer alex-token")
      .send({ name: "groceries" });

    expect(res.status).toBe(409);
    expect(db.docs["households/houseA"].customCategories).toBeUndefined();
  });
});

// List and use a custom category in expenses and budgets (#247)
describe("Household categories", () => {
  const base = "/api/households/houseA";
  const defaults = ["Rent", "Utilities", "Groceries", "Household", "Entertainment", "Other"];

  beforeEach(() => {
    seed();
    authenticate();
    db.docs["households/houseA"].memberIds.push("pat");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns the defaults to a member of a household with no custom categories", async () => {
    const result = await request(app)
      .get(`${base}/categories`)
      .set("Authorization", "Bearer pat-token");

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ categories: defaults });
  });

  it("lists Pets and saves a Pets expense and budget for a regular member", async () => {
    jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-15T17:00:00Z"));

    const added = await request(app)
      .post(`${base}/categories`)
      .set("Authorization", "Bearer alex-token")
      .send({ name: "Pets" });
    expect(added.status).toBe(201);

    const listed = await request(app)
      .get(`${base}/categories`)
      .set("Authorization", "Bearer pat-token");
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual({ categories: [...defaults, "Pets"] });

    const otherHousehold = await request(app)
      .get("/api/households/houseB/categories")
      .set("Authorization", "Bearer sam-token");
    expect(otherHousehold.status).toBe(200);
    expect(otherHousehold.body).toEqual({ categories: defaults });

    const expense = await request(app)
      .post(`${base}/expenses`)
      .set("Authorization", "Bearer pat-token")
      .send({
        category: "Pets",
        description: "Pet food",
        date: "2026-12-10",
        amountCents: 2400,
        payerId: "pat",
        split: "equal",
        memberIds: ["alex", "pat"],
      });
    expect(expense.status).toBe(201);
    expect(db.docs[`expenses/${expense.body.id}`]).toMatchObject({
      householdId: "houseA",
      category: "Pets",
      amountCents: 2400,
    });

    const budget = await request(app)
      .post(`${base}/budgets`)
      .set("Authorization", "Bearer pat-token")
      .send({ category: "Pets", month: "2026-12", limitCents: 10000 });
    expect(budget.status).toBe(201);
    expect(db.docs[`budgets/${budget.body.id}`]).toMatchObject({
      householdId: "houseA",
      category: "Pets",
      month: "2026-12",
      limitCents: 10000,
    });

    const progress = await request(app)
      .get(`${base}/budget-progress`)
      .set("Authorization", "Bearer pat-token");
    expect(progress.status).toBe(200);
    expect(progress.body.categories).toContainEqual({
      category: "Pets",
      spentCents: 2400,
      limitCents: 10000,
      leftCents: 7600,
    });
  });
});

describe("GET /api/households/:householdId/members and /expenses", () => {
  beforeEach(() => {
    seed();
    authenticate();
  });

  it("returns the members' uid and username, without email", async () => {
    db.docs["households/houseA"].memberIds = ["alex", "sam"];

    const res = await request(app)
      .get("/api/households/houseA/members")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { uid: "alex", username: "Alex" },
      { uid: "sam", username: "Sam" },
    ]);
  });

  it("refuses the members list to someone outside the household", async () => {
    const res = await request(app)
      .get("/api/households/houseA/members")
      .set("Authorization", "Bearer sam-token");

    expect(res.status).toBe(403);
  });

  it("returns 401 for members and expenses without a token", async () => {
    const members = await request(app).get("/api/households/houseA/members");
    const expenses = await request(app).get("/api/households/houseA/expenses");

    expect(members.status).toBe(401);
    expect(expenses.status).toBe(401);
  });

  it("returns only this household's expenses, newest first", async () => {
    db.docs["expenses/e1"] = { householdId: "houseA", amountCents: 1000, description: "Old", date: "2026-11-01", payerId: "alex", category: "Groceries" };
    db.docs["expenses/e2"] = { householdId: "houseA", amountCents: 2500, description: "New", date: "2026-11-15", payerId: "alex", category: "Utilities" };
    db.docs["expenses/e3"] = { householdId: "houseB", amountCents: 999, description: "Not ours", date: "2026-11-20", payerId: "sam", category: "Other" };

    const res = await request(app)
      .get("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.map((e) => e.id)).toEqual(["e2", "e1"]);
    expect(res.body[0].description).toBe("New");
  });

  it("returns an empty list when the household has no expenses yet", async () => {
    const res = await request(app)
      .get("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("refuses the expenses list to someone outside the household", async () => {
    const res = await request(app)
      .get("/api/households/houseA/expenses")
      .set("Authorization", "Bearer sam-token");

    expect(res.status).toBe(403);
  });
});

describe("POST /api/households/:householdId/expenses", () => {
  beforeEach(() => {
    seed();
    authenticate();
    db.docs["households/houseA"].memberIds = ["alex", "sam", "pat"];
    db.docs["users/pat"] = {
      email: "pat@example.com",
      username: "Pat",
      currentHouseholdId: "houseA",
    };
  });

  function expenseKeys() {
    return Object.keys(db.docs).filter((key) => key.startsWith("expenses/"));
  }

  it("saves an equal split using the extra-cent rule", async () => {
    const res = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents: 1000,
        description: "  Groceries  ",
        date: "2026-11-13",
        payerId: "alex",
        category: "Groceries",
        split: "equal",
        memberIds: ["alex", "sam", "pat"],
        shares: [{ userId: "alex", amountCents: 1000 }],
      });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      householdId: "houseA",
      amountCents: 1000,
      description: "Groceries",
      date: "2026-11-13",
      payerId: "alex",
      category: "Groceries",
      split: "equal",
      shares: [
        { userId: "alex", amountCents: 334 },
        { userId: "sam", amountCents: 333 },
        { userId: "pat", amountCents: 333 },
      ],
    });

    const stored = db.docs[`expenses/${res.body.id}`];
    expect(stored).toEqual({
      householdId: "houseA",
      createdBy: "alex",
      amountCents: 1000,
      description: "Groceries",
      date: "2026-11-13",
      payerId: "alex",
      category: "Groceries",
      split: "equal",
      shares: res.body.shares,
    });
  });

  it("records the signed-in member as creator when someone else paid", async () => {
    const path = "/api/households/houseA/expenses";
    db.docs["expenses/legacy"] = {
      householdId: "houseA", payerId: "sam", date: "2026-11-01",
      amountCents: 200, shares: [{ userId: "sam", amountCents: 200 }],
    };
    const created = await request(app).post(path)
      .set("Authorization", "Bearer alex-token")
      .send({
        payerId: "sam", createdBy: "pat", category: "Groceries", description: "Lunch",
        date: "2026-11-29", amountCents: 1200, split: "equal", memberIds: ["alex", "sam"],
      });

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ payerId: "sam", createdBy: "alex" });
    expect(db.docs[`expenses/${created.body.id}`]).toMatchObject({ payerId: "sam", createdBy: "alex" });
    const list = await request(app).get(path).set("Authorization", "Bearer sam-token");
    expect(list.status).toBe(200);
    expect(list.body.find(row => row.id === created.body.id).createdBy).toBe("alex");
    expect(list.body.find(row => row.id === "legacy")).not.toHaveProperty("createdBy");
    expect(db.docs["expenses/legacy"]).not.toHaveProperty("createdBy");
  });

  it("gives the first selected member the extra cent when the payer is not in the split", async () => {
    const res = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents: 1001,
        description: "Dinner",
        date: "2026-11-13",
        payerId: "alex",
        category: "Entertainment",
        split: "equal",
        memberIds: ["sam", "pat"],
      });

    expect(res.status).toBe(201);
    expect(res.body.shares).toEqual([
      { userId: "sam", amountCents: 501 },
      { userId: "pat", amountCents: 500 },
    ]);
  });

  it("saves a custom split with the shares that were sent", async () => {
    const res = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer sam-token")
      .send({
        amountCents: 1000,
        description: "Rent",
        date: "2026-11-01",
        payerId: "sam",
        category: "Rent",
        split: "custom",
        shares: [
          { userId: "alex", amountCents: 0 },
          { memberId: "sam", amountCents: 700 },
          { userId: "pat", amountCents: 300 },
        ],
      });

    expect(res.status).toBe(201);
    expect(db.docs[`expenses/${res.body.id}`].shares).toEqual([
      { userId: "alex", amountCents: 0 },
      { userId: "sam", amountCents: 700 },
      { userId: "pat", amountCents: 300 },
    ]);
  });

  it("saves $50, $30, and $20 custom amounts and returns them to another household member", async () => {
    const expenses = "/api/households/houseA/expenses";
    const shares = [
      { userId: "alex", amountCents: 5000 },
      { userId: "sam", amountCents: 3000 },
      { userId: "pat", amountCents: 2000 },
    ];
    const created = await request(app)
      .post(expenses)
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents: 10000,
        description: "Dinner",
        date: "2026-11-13",
        payerId: "alex",
        category: "Groceries",
        split: "custom",
        shares,
      });

    expect(created.status).toBe(201);
    expect(created.body.shares).toEqual(shares);
    const listed = await request(app)
      .get(expenses)
      .set("Authorization", "Bearer sam-token");
    expect(listed.status).toBe(200);
    expect(listed.body).toContainEqual(expect.objectContaining({
      id: created.body.id, amountCents: 10000, shares,
    }));
  });

  it("rejects an expense when the category is missing and saves nothing", async () => {
    const res = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents: 1000,
        description: "Groceries",
        date: "2026-11-13",
        payerId: "alex",
        split: "equal",
        memberIds: ["alex"],
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Category is required");
    expect(expenseKeys()).toEqual([]);
  });

  it("rejects a category that is not one of the six", async () => {
    const res = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents: 500,
        description: "Snacks",
        date: "2026-11-13",
        payerId: "alex",
        category: "Food",
        split: "equal",
        memberIds: ["alex"],
      });

    expect(res.status).toBe(400);
    expect(expenseKeys()).toEqual([]);
  });

  it("rejects $90 in custom shares on a $100 expense", async () => {
    const res = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents: 10000,
        description: "Utilities",
        date: "2026-11-13",
        payerId: "alex",
        category: "Utilities",
        split: "custom",
        shares: [
          { userId: "alex", amountCents: 5000 },
          { userId: "sam", amountCents: 4000 },
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Shares must add up to the expense amount");
    expect(expenseKeys()).toEqual([]);
  });

  function postPercentShares(amountCents, shares) {
    return request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents,
        description: "Dinner",
        date: "2026-11-13",
        payerId: "alex",
        category: "Groceries",
        split: "custom",
        shares,
      });
  }

  it("saves 50%, 30%, 20% of $100 as cent shares", async () => {
    const res = await postPercentShares(10000, [
      { userId: "alex", percent: 50 },
      { memberId: "sam", percent: 30 },
      { userId: "pat", percent: 20 },
    ]);
    const expected = [
      { userId: "alex", amountCents: 5000 },
      { userId: "sam", amountCents: 3000 },
      { userId: "pat", amountCents: 2000 },
    ];
    expect(res.status).toBe(201);
    expect(res.body.shares).toEqual(expected);
    expect(db.docs[`expenses/${res.body.id}`].shares).toEqual(expected);
  });

  it.each([10, 25])("rejects 50%%, 30%% and %i%% without saving", async (last) => {
    const res = await postPercentShares(10000, [
      { userId: "alex", percent: 50 }, { userId: "sam", percent: 30 },
      { userId: "pat", percent: last },
    ]);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Percentages must add up to 100");
    expect(expenseKeys()).toEqual([]);
  });

  it.each([
    ["payer gets the odd cent", 1001, ["sam", "alex"], [50, 50], [500, 501]],
    ["payer outside the split", 1001, ["sam", "pat"], [50, 50], [501, 500]],
    ["two leftover cents", 2, ["sam", "pat", "alex"], [33, 33, 34], [1, 0, 1]],
    ["zero-percent payer", 1, ["alex", "pat", "sam"], [0, 50, 50], [0, 1, 0]],
    ["exact share for payer", 10, ["alex", "sam", "pat"], [10, 45, 45], [1, 5, 4]],
    ["largest supported total", Number.MAX_SAFE_INTEGER, ["alex", "sam"], [99, 1],
      [8917127262193582, 90071992547409]],
  ])("rounds in cents: %s", async (_label, total, ids, percents, cents) => {
    const res = await postPercentShares(total, ids.map((userId, i) => ({ userId, percent: percents[i] })));
    expect(res.status).toBe(201);
    expect(res.body.shares).toEqual(ids.map((userId, i) => ({ userId, amountCents: cents[i] })));
  });

  it.each([
    ["mixed units", [{ userId: "alex", percent: 50 }, { userId: "sam", amountCents: 5000 }]],
    ["both units on the same share", [{ userId: "alex", percent: 90, amountCents: 10000 }]],
    ["missing percentage", [{ userId: "alex", percent: 100 }, { userId: "sam" }]],
    ["fractional values", [{ userId: "alex", percent: 50.5 }, { userId: "sam", percent: 49.5 }]],
    ["string percentage", [{ userId: "alex", percent: "100" }]],
    ["out-of-range values", [{ userId: "alex", percent: -1 }, { userId: "sam", percent: 101 }]],
    ["duplicate member", [{ userId: "sam", percent: 50 }, { memberId: "sam", percent: 50 }]],
    ["nonmember", [{ userId: "outsider", percent: 100 }]],
  ])("rejects %s without saving", async (_label, shares) => {
    const res = await postPercentShares(10000, shares);
    expect(res.status).toBe(400);
    expect(expenseKeys()).toEqual([]);
  });

  it("rejects a payer or split member from outside the household", async () => {
    const outsiderPayer = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents: 1000,
        description: "Groceries",
        date: "2026-11-13",
        payerId: "outsider",
        category: "Groceries",
        split: "equal",
        memberIds: ["alex"],
      });

    const outsiderShare = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer alex-token")
      .send({
        amountCents: 1000,
        description: "Groceries",
        date: "2026-11-13",
        payerId: "alex",
        category: "Groceries",
        split: "custom",
        shares: [{ userId: "outsider", amountCents: 1000 }],
      });

    expect(outsiderPayer.status).toBe(400);
    expect(outsiderShare.status).toBe(400);
    expect(expenseKeys()).toEqual([]);
  });

  it("refuses the expense to someone who is not in the household", async () => {
    db.docs["households/houseA"].memberIds = ["alex"];

    const res = await request(app)
      .post("/api/households/houseA/expenses")
      .set("Authorization", "Bearer sam-token")
      .send({
        amountCents: 1000,
        description: "Groceries",
        date: "2026-11-13",
        payerId: "alex",
        category: "Groceries",
        split: "equal",
        memberIds: ["alex"],
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("You are not a member of this household");
    expect(expenseKeys()).toEqual([]);
  });

  it("returns 401 when the token is missing", async () => {
    const res = await request(app)
      .post("/api/households/houseA/expenses")
      .send({
        amountCents: 1000,
        description: "Groceries",
        date: "2026-11-13",
        payerId: "alex",
        category: "Groceries",
        split: "equal",
        memberIds: ["alex"],
      });

    expect(res.status).toBe(401);
    expect(expenseKeys()).toEqual([]);
  });
});

describe("GET /api/households/current", () => {
  beforeEach(() => {
    seed();
    authenticate();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns the current household and member names in the dashboard response shape", async () => {
    db.docs["households/houseA"].memberIds = ["sam", "alex"];
    db.docs["households/houseA"].internalNote = "Keep this in Firestore";
    db.docs["users/alex"].uid = "untrusted-profile-field";
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { uid: "alex", username: "Alex" },
      household: {
        id: "houseA",
        name: "Apartment A",
        adminId: "alex",
        memberIds: ["sam", "alex"],
        inviteCode: "AAAAAAAA",
      },
      members: [{ uid: "sam", username: "Sam" }, { uid: "alex", username: "Alex" }],
      month: expect.stringMatching(/^\d{4}-\d{2}$/),
      spentCents: 0,
      byCategory: [],
      byMember: [],
      budgetStatus: ["Rent", "Utilities", "Groceries", "Household", "Entertainment", "Other"].map(
        (category) => ({ category, spentCents: 0, limitCents: null, leftCents: null })
      ),
      balanceCents: 0,
    });
  });

  it("handles /current before the household ID route", async () => {
    db.docs["households/current"] = {
      name: "A document literally named current",
      memberIds: ["alex"],
    };
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.household.id).toBe("houseA");
  });

  it("uses the authenticated user's saved selection and does not change either household", async () => {
    db.docs["households/houseB"].memberIds = ["sam", "alex"];
    const before = structuredClone(db.docs);
    const first = await request(app)
      .get("/api/households/current?uid=sam&householdId=houseB")
      .set("Authorization", "Bearer alex-token");
    expect(first.status).toBe(200);
    expect(first.body.household.id).toBe("houseA");
    expect(first.body.members).toEqual([{ uid: "alex", username: "Alex" }]);
    expect(db.docs).toEqual(before);

    db.docs["users/alex"].currentHouseholdId = "houseB";
    const second = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");
    expect(second.status).toBe(200);
    expect(second.body.household.id).toBe("houseB");
    expect(second.body.members.map((member) => member.uid)).toEqual(["sam", "alex"]);
  });

  it.each([null, undefined])("returns an empty household when currentHouseholdId is %s", async (id) => {
    db.docs["users/alex"].currentHouseholdId = id;
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: { uid: "alex", username: "Alex" }, household: null, members: [] });
  });

  it("handles a signed-in user whose Firestore profile has not been saved yet", async () => {
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer pat-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: { uid: "pat", username: "pat" }, household: null, members: [] });
    expect(db.docs["users/pat"]).toBeUndefined();
  });

  it("reads a newly created household even when the creator's profile has only the current ID", async () => {
    const created = await request(app)
      .post("/api/households")
      .set("Authorization", "Bearer pat-token")
      .send({ name: "Cabin" });
    expect(created.status).toBe(201);
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer pat-token");

    expect(res.status).toBe(200);
    expect(res.body.household).toEqual(created.body);
    expect(res.body.user).toEqual({ uid: "pat", username: "pat" });
    expect(res.body.members).toEqual([{ uid: "pat", username: "pat" }]);
  });

  it("reads the household selected by joining and keeps members with missing usernames", async () => {
    const joined = await request(app)
      .post("/api/households/join")
      .set("Authorization", "Bearer alex-token")
      .send({ inviteCode: "BBBBBBBB" });
    expect(joined.status).toBe(200);
    delete db.docs["users/sam"];
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.household).toEqual(joined.body);
    expect(res.body.members).toEqual([{ uid: "sam", username: "sam" }, { uid: "alex", username: "Alex" }]);
  });

  it("returns 404 when the saved household was deleted", async () => {
    delete db.docs["households/houseA"];
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Household not found" });
  });

  it("returns 403 before loading other profiles if the user no longer belongs to the saved household", async () => {
    db.docs["users/alex"].currentHouseholdId = "houseB";
    const read = jest.spyOn(db, "collection");
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You are not a member of this household" });
    expect(read.mock.calls).toEqual([["users"], ["households"]]);
  });

  it.each(["", "Bearer invalid-token"])("requires authentication before reading Firestore (%s)", async (header) => {
    const read = jest.spyOn(db, "collection");
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", header);

    expect(res.status).toBe(401);
    expect(read).not.toHaveBeenCalled();
    expect(res.body.error).toEqual(expect.any(String));
  });

  it("passes a database failure to the existing error handler", async () => {
    jest.spyOn(db, "collection").mockImplementationOnce(() => {
      throw new Error("Database unavailable");
    });
    jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Something went wrong on the server" });
  });

  it.each(["", 123, "houseA/other/nested"])("rejects an invalid stored household ID (%s)", async (id) => {
    db.docs["users/alex"].currentHouseholdId = id;
    jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Something went wrong on the server" });
  });
});

describe("GET /api/households/:householdId/balances", () => {
  beforeEach(() => {
    seed();
    authenticate();
    db.docs["households/houseA"].memberIds = ["alex", "sam", "pat"];
  });

  it("returns the running balance from saved shares", async () => {
    db.docs["expenses/groceries"] = {
      householdId: "houseA",
      amountCents: 1000,
      payerId: "alex",
      shares: [
        { userId: "alex", amountCents: 334 },
        { userId: "sam", amountCents: 333 },
        { userId: "pat", amountCents: 333 },
      ],
    };
    db.docs["expenses/other-house"] = {
      householdId: "houseB",
      amountCents: 5000,
      payerId: "alex",
      shares: [{ userId: "alex", amountCents: 5000 }],
    };

    const res = await request(app)
      .get("/api/households/houseA/balances")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { userId: "alex", balanceCents: 666 },
      { userId: "sam", balanceCents: -333 },
      { userId: "pat", balanceCents: -333 },
    ]);
    expect(res.body.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
  });

  it("leaves a member out of the expense at zero", async () => {
    db.docs["expenses/dinner"] = {
      householdId: "houseA",
      amountCents: 800,
      payerId: "alex",
      shares: [
        { userId: "alex", amountCents: 400 },
        { userId: "sam", amountCents: 400 },
      ],
    };

    const res = await request(app)
      .get("/api/households/houseA/balances")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { userId: "alex", balanceCents: 400 },
      { userId: "sam", balanceCents: -400 },
      { userId: "pat", balanceCents: 0 },
    ]);
  });

  it("returns zeros when the household has no expenses yet", async () => {
    const res = await request(app)
      .get("/api/households/houseA/balances")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { userId: "alex", balanceCents: 0 },
      { userId: "sam", balanceCents: 0 },
      { userId: "pat", balanceCents: 0 },
    ]);
  });

  it("returns 401 without a token and 403 for someone outside the household", async () => {
    const missing = await request(app).get("/api/households/houseA/balances");
    const outsider = await request(app)
      .get("/api/households/houseB/balances")
      .set("Authorization", "Bearer alex-token");

    expect(missing.status).toBe(401);
    expect(outsider.status).toBe(403);
  });
});

describe("GET /api/households/current dashboard numbers (#93)", () => {
  beforeEach(() => {
    seed();
    authenticate();
    db.docs["households/houseA"].memberIds = ["alex", "sam", "pat"];
    // Nov 20 2026, 10 AM in Toronto
    jest.spyOn(Date, "now").mockReturnValue(new Date("2026-11-20T15:00:00Z").getTime());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function addExpense(id, data) {
    db.docs[`expenses/${id}`] = { householdId: "houseA", split: "equal", category: "Other", ...data };
  }

  it("returns this month's spending and the user's running balance", async () => {
    addExpense("groceries", {
      amountCents: 1000,
      date: "2026-11-03",
      category: "Groceries",
      payerId: "alex",
      shares: [
        { userId: "alex", amountCents: 334 },
        { userId: "sam", amountCents: 333 },
        { userId: "pat", amountCents: 333 },
      ],
    });
    addExpense("internet", {
      amountCents: 3000,
      date: "2026-11-10",
      category: "Utilities",
      payerId: "sam",
      split: "custom",
      shares: [
        { userId: "sam", amountCents: 1000 },
        { userId: "pat", amountCents: 2000 },
      ],
    });

    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.month).toBe("2026-11");
    expect(res.body.spentCents).toBe(4000);
    // alex paid 1000 and owes 334, and is not in the internet bill
    expect(res.body.balanceCents).toBe(666);

    // check each member's assigned shares across both categories (#141)
    expect(res.body.byCategory).toEqual([
      { category: "Groceries", totalCents: 1000 },
      { category: "Utilities", totalCents: 3000 },
    ]);
    expect(res.body.byMember).toEqual([
      {
        uid: "alex",
        username: "Alex",
        totalCents: 334,
        categories: [{ category: "Groceries", totalCents: 334 }],
      },
      {
        uid: "pat",
        username: "pat",
        totalCents: 2333,
        categories: [
          { category: "Groceries", totalCents: 333 },
          { category: "Utilities", totalCents: 2000 },
        ],
      },
      {
        uid: "sam",
        username: "Sam",
        totalCents: 1333,
        categories: [
          { category: "Groceries", totalCents: 333 },
          { category: "Utilities", totalCents: 1000 },
        ],
      },
    ]);


  });

  it("counts only this month in the spending but keeps older months in the balance", async () => {
    addExpense("october-rent", {
      amountCents: 90000,
      date: "2026-10-01",
      payerId: "sam",
      shares: [
        { userId: "alex", amountCents: 30000 },
        { userId: "sam", amountCents: 30000 },
        { userId: "pat", amountCents: 30000 },
      ],
    });
    addExpense("november-snacks", {
      amountCents: 600,
      date: "2026-11-15",
      payerId: "alex",
      shares: [
        { userId: "alex", amountCents: 300 },
        { userId: "pat", amountCents: 300 },
      ],
    });

    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.spentCents).toBe(600);
    expect(res.body.balanceCents).toBe(-30000 + 600 - 300);

    // the report includes only November shares (#141)
    expect(res.body.byCategory).toEqual([{ category: "Other", totalCents: 600 }]);
    expect(res.body.byMember).toEqual([
      expect.objectContaining({ uid: "alex", totalCents: 300 }),
      expect.objectContaining({ uid: "pat", totalCents: 300 }),
    ]);
  });

  it("does not count another household's expenses", async () => {
    // alex owes in houseB, but the dashboard is for houseA
    db.docs["expenses/other-house"] = {
      householdId: "houseB",
      amountCents: 5000,
      date: "2026-11-05",
      payerId: "sam",
      split: "equal",
      category: "Other",
      shares: [{ userId: "sam", amountCents: 2500 }, { userId: "alex", amountCents: 2500 }],
    };

    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.spentCents).toBe(0);
    expect(res.body.balanceCents).toBe(0);
    expect(res.body.byCategory).toEqual([]);
    expect(res.body.byMember).toEqual([]);
  });

  it("shows an older balance when nothing was spent this month", async () => {
    addExpense("october-hydro", {
      amountCents: 6000,
      date: "2026-10-20",
      payerId: "alex",
      shares: [
        { userId: "alex", amountCents: 2000 },
        { userId: "sam", amountCents: 2000 },
        { userId: "pat", amountCents: 2000 },
      ],
    });

    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.spentCents).toBe(0);
    expect(res.body.balanceCents).toBe(4000);
  });

  it("uses Toronto time for the month, so Nov 30 at 10 PM is still November", async () => {
    // Dec 1 at 3 AM UTC is Nov 30 at 10 PM in Toronto
    Date.now.mockReturnValue(new Date("2026-12-01T03:00:00Z").getTime());
    addExpense("late-november", {
      amountCents: 1500,
      date: "2026-11-30",
      payerId: "alex",
      shares: [{ userId: "alex", amountCents: 1500 }],
    });
    addExpense("early-december", {
      amountCents: 700,
      date: "2026-12-01",
      payerId: "alex",
      shares: [{ userId: "alex", amountCents: 700 }],
    });

    const res = await request(app)
      .get("/api/households/current")
      .set("Authorization", "Bearer alex-token");

    expect(res.status).toBe(200);
    expect(res.body.month).toBe("2026-11");
    expect(res.body.spentCents).toBe(1500);
  });
});

describe("GET /api/households/:householdId/balance-summary (OC1)", () => {
  const path = "/api/households/houseA/balance-summary";
  const get = (url = path) => request(app).get(url).set("Authorization", "Bearer sam-token");

  beforeEach(() => {
    seed();
    authenticate();
    db.docs["households/houseA"].memberIds = ["alex", "sam", "pat"];
    db.docs["users/pat"] = { username: "Pat" };
  });

  function expense(id, date, payerId, shares, householdId = "houseA") {
    const amountCents = shares.reduce((sum, share) => sum + share.amountCents, 0);
    db.docs[`expenses/${id}`] = { householdId, description: id, date, payerId, amountCents, shares };
  }

  it("shows the signed-in member owing $45 across three expenses, matching /balances and /debts", async () => {
    for (const [id, date] of [["gas", "2026-11-01"], ["food", "2026-11-02"], ["water", "2026-11-03"]]) {
      expense(id, date, "alex", [
        { userId: "alex", amountCents: 1500 },
        { memberId: "sam", amountCents: 1500 },
      ]);
    }
    expense("before-joining", "2026-10-18", "alex", [{ userId: "alex", amountCents: 900 }]);
    expense("other-house", "2026-11-04", "alex", [{ userId: "sam", amountCents: 50000 }], "houseB");

    const summary = await get(path + "?userId=alex");
    const balances = await get("/api/households/houseA/balances");
    const debts = await get("/api/households/houseA/debts");
    expect(summary.status).toBe(200);
    expect(summary.body.netBalanceCents).toBe(-4500);
    expect(balances.body).toContainEqual({ userId: "sam", balanceCents: summary.body.netBalanceCents });
    expect(summary.body.directDebts).toEqual([
      { userId: "alex", username: "Alex", direction: "iOwe", amountCents: 4500 },
    ]);
    expect(debts.body.debts).toContainEqual(expect.objectContaining({
      fromUserId: "sam", toUserId: "alex", amountCents: 4500,
    }));
    // Settle Up sends this back as expectedSuggestedCents (#208).
    expect(summary.body.suggestedPayments).toEqual([
      expect.objectContaining({ payerId: "sam", receiverId: "alex", amountCents: 4500 }),
    ]);
    expect(summary.body.expenses.map(e => e.id)).toEqual(["water", "food", "gas"]);
    expect(summary.body.expenses[0]).toEqual({
      id: "water", date: "2026-11-03", description: "water", amountCents: 3000,
      myShareCents: 1500, payerId: "alex", paidByMe: false,
    });
  });

  it("includes older expenses, including one I paid even though I had no share", async () => {
    expense("old", "2026-10-01", "sam", [{ userId: "alex", amountCents: 400 }]);
    for (let i = 0; i < 51; i++) {
      expense("recent-" + i, "2026-11-12", "alex", [{ userId: "sam", amountCents: 1 }]);
    }
    const { body } = await get();
    expect(body.expenses).toHaveLength(52);
    expect(body.expenses[51]).toEqual(expect.objectContaining({ id: "old", paidByMe: true, myShareCents: 0 }));
    expect(body.directDebts).toEqual([{ userId: "alex", username: "Alex", direction: "owedToMe", amountCents: 349 }]);
  });

  it("returns only my payments, and the four parts add up to my net balance", async () => {
    expense("a", "2026-11-01", "alex", [{ userId: "sam", amountCents: 2000 }]);
    expense("b", "2026-11-02", "sam", [{ userId: "pat", amountCents: 800 }]);
    function record(id, payerId, receiverId, amountCents) {
      db.docs[`settlements/${id}`] = { householdId: "houseA", date: "2026-11-03", payerId, receiverId, amountCents };
    }
    record("made", "sam", "alex", 500);
    record("received", "pat", "sam", 100);
    record("other", "alex", "pat", 25);
    const { body } = await get();
    expect(body.payments).toHaveLength(2);
    expect(body.payments).toEqual(expect.arrayContaining([
      expect.objectContaining({ payerId: "sam", receiverId: "alex", amountCents: 500 }),
      expect.objectContaining({ payerId: "pat", receiverId: "sam", amountCents: 100 }),
    ]));
    expect(body.breakdown).toEqual({
      expensesPaidCents: 800, mySharesCents: 2000, paymentsMadeCents: 500, paymentsReceivedCents: 100,
    });
    expect(body.netBalanceCents).toBe(-800);
  });

  it("returns an empty summary for a settled member with no activity", async () => {
    const { body } = await get();
    expect(body).toEqual({
      netBalanceCents: 0, directDebts: [], suggestedPayments: [], expenses: [], payments: [],
      breakdown: { expensesPaidCents: 0, mySharesCents: 0, paymentsMadeCents: 0, paymentsReceivedCents: 0 },
    });
  });

  it("requires sign-in and household membership", async () => {
    expect((await request(app).get(path)).status).toBe(401);
    db.docs["households/houseA"].memberIds = ["alex"];
    expect((await get()).status).toBe(403);
  });
});

describe("GET /api/households/:householdId/suggested-payments (OC2)", () => {
  const path = "/api/households/houseA/suggested-payments";
  const get = () => request(app).get(path).set("Authorization", "Bearer sam-token");

  beforeEach(() => {
    seed();
    authenticate();
    db.docs["households/houseA"].memberIds = ["alex", "sam", "pat"];
    db.docs["users/pat"] = { username: "Pat" };
  });

  function addExpense(id, payerId, shareIds, shareCents, householdId = "houseA") {
    db.docs[`expenses/${id}`] = {
      householdId, payerId, amountCents: shareCents * shareIds.length,
      shares: shareIds.map(userId => ({ userId, amountCents: shareCents })),
    };
  }

  it("returns both $30 payments with usernames for a $90 three-way split", async () => {
    addExpense("groceries", "alex", ["alex", "sam", "pat"], 3000);
    addExpense("other-house", "sam", ["alex"], 700, "houseB");
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ payments: [
      { payerId: "pat", payerUsername: "Pat", receiverId: "alex", receiverUsername: "Alex", amountCents: 3000 },
      { payerId: "sam", payerUsername: "Sam", receiverId: "alex", receiverUsername: "Alex", amountCents: 3000 },
    ] });
  });

  it("returns an empty payments array when a recorded payment settles the household", async () => {
    addExpense("lunch", "alex", ["sam"], 1000);
    db.docs["settlements/repaid"] = {
      householdId: "houseA", payerId: "sam", receiverId: "alex", amountCents: 1000,
    };
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ payments: [] });
  });

  it("suggests paying the final creditor when the middle member nets to zero", async () => {
    addExpense("first", "sam", ["alex"], 1000);
    addExpense("second", "pat", ["sam"], 1000);
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ payments: [
      { payerId: "alex", payerUsername: "Alex", receiverId: "pat", receiverUsername: "Pat", amountCents: 1000 },
    ] });
  });

  it("requires a signed-in member of the requested household", async () => {
    expect((await request(app).get(path)).status).toBe(401);
    db.docs["households/houseA"].memberIds = ["alex", "pat"];
    expect((await get()).status).toBe(403);
  });
});
