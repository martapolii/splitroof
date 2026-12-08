const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// A small fake Firestore so these tests run without Firebase keys.
// Documents live in a plain object keyed "collection/id", for example "budgets/b1".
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

// The route works out "this month" in Toronto time, so the test does the same.
function torontoMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  return `${parts.find((p) => p.type === "year").value}-${parts.find((p) => p.type === "month").value}`;
}

const MONTH = torontoMonth();
const LAST_MONTH = (() => {
  const [year, month] = MONTH.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
})();

// An expense paid and owed by alex, so the dashboard's other numbers still work.
function expense(category, amountCents, month = MONTH) {
  return {
    householdId: "houseA",
    amountCents,
    category,
    date: `${month}-10`,
    payerId: "alex",
    shares: [{ userId: "alex", amountCents }],
  };
}

function budget(category, limitCents, month = MONTH) {
  return { householdId: "houseA", category, month, limitCents };
}

// Fills the fake database before each test: one household with one member, plus the
// expenses and budgets you pass in. Amounts are in cents ($120 = 12000).
function seed({ expenses = [], budgets = [] } = {}) {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["users/alex"] = { username: "Alex", currentHouseholdId: "houseA" };
  expenses.forEach((item, index) => {
    db.docs[`expenses/e${index}`] = item;
  });
  budgets.forEach((item, index) => {
    db.docs[`budgets/b${index}`] = item;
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

// HM14 (#226): the dashboard route (GET /current) returns each category's budget status
// for this month. The frontend shows the cards and works out the 90% and 100% warnings.
describe("budget status on the dashboard (HM14, #226)", () => {
  beforeEach(() => {
    authenticate();
  });

  // HM3 test 1 in #56, with its budget status check from Iteration 2: a household with
  // expenses and budgets this month. $120, $180 and $200 spent of a $200 budget are the
  // "ok", "warning" (90%) and "over" (100%) cases on the Budget Progress page.
  it("shows each category's spent, limit and what is left for this month", async () => {
    seed({
      expenses: [
        expense("Groceries", 7000),
        expense("Groceries", 5000),
        expense("Utilities", 18000),
        expense("Entertainment", 20000),
        expense("Other", 500),
      ],
      budgets: [
        budget("Groceries", 20000),
        budget("Utilities", 20000),
        budget("Entertainment", 20000),
      ],
    });

    const res = await getAs("/api/households/current");

    expect(res.status).toBe(200);
    expect(res.body.budgetStatus).toEqual([
      { category: "Rent", spentCents: 0, limitCents: null, leftCents: null },
      { category: "Utilities", spentCents: 18000, limitCents: 20000, leftCents: 2000 },
      { category: "Groceries", spentCents: 12000, limitCents: 20000, leftCents: 8000 },
      { category: "Household", spentCents: 0, limitCents: null, leftCents: null },
      { category: "Entertainment", spentCents: 20000, limitCents: 20000, leftCents: 0 },
      // Spending with no budget set still shows, with no limit
      { category: "Other", spentCents: 500, limitCents: null, leftCents: null },
    ]);
  });

  it("shows the same numbers as the Budget Progress route", async () => {
    seed({
      expenses: [expense("Groceries", 12000), expense("Utilities", 18000)],
      budgets: [budget("Groceries", 20000), budget("Utilities", 20000)],
    });

    const dashboard = await getAs("/api/households/current");
    const progress = await getAs("/api/households/houseA/budget-progress");

    expect(progress.status).toBe(200);
    expect(dashboard.body.budgetStatus).toEqual(progress.body.categories);
  });

  it("does not count another month's spending, and keeps last month's limit", async () => {
    seed({
      expenses: [expense("Groceries", 3000), expense("Groceries", 9999, LAST_MONTH)],
      budgets: [budget("Groceries", 10000, LAST_MONTH)],
    });

    const res = await getAs("/api/households/current");
    const groceries = res.body.budgetStatus.find((row) => row.category === "Groceries");

    expect(groceries).toEqual({
      category: "Groceries",
      spentCents: 3000,
      limitCents: 10000,
      leftCents: 7000,
    });
  });

  it("shows no limits when the household has no budgets", async () => {
    seed({ expenses: [expense("Groceries", 4000)] });

    const res = await getAs("/api/households/current");

    expect(res.status).toBe(200);
    expect(res.body.budgetStatus.every((row) => row.limitCents === null)).toBe(true);
    expect(res.body.budgetStatus.find((row) => row.category === "Groceries").spentCents).toBe(4000);
  });

  it("does not change the other dashboard numbers", async () => {
    seed({
      expenses: [expense("Groceries", 12000)],
      budgets: [budget("Groceries", 20000)],
    });

    const res = await getAs("/api/households/current");

    expect(res.body.month).toBe(MONTH);
    expect(res.body.spentCents).toBe(12000);
    expect(res.body.byCategory).toEqual([{ category: "Groceries", totalCents: 12000 }]);
    expect(res.body.balanceCents).toBe(0);
  });
});