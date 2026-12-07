const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// HM19 (#239, #240). Its own fake model: the question decides what the "model" picks.
jest.mock("../src/services/assistantModel", () => {
  const budget = (input) => ({ name: "category_budget", input });
  const picks = {
    "Are we on track with our groceries budget?": budget({ category: "groceries" }),
    "How is our entertainment budget looking?": budget({ category: "Entertainment" }),
    "Are we over budget on utilities?": budget({ category: "UTILITIES" }),
    "How is the rent budget?": budget({ category: "rent" }),
    "How is the yacht budget?": budget({ category: "Yachts" }),
    "category as a number": budget({ category: 200 }),
    "no category": budget({}),
    "an extra argument": budget({ category: "Groceries", month: "2026-10" }),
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
const { OUT_OF_SCOPE_ANSWER, TOOLS } = require("../src/services/assistantService");

const PATH = "/api/households/houseA/assistant";
const GROCERIES = "Are we on track with our groceries budget?";
const ENTERTAINMENT = "How is our entertainment budget looking?";

let nextExpense = 1;
function expense(householdId, category, amountCents, date) {
  db.docs[`expenses/x${nextExpense++}`] = {
    householdId,
    amountCents,
    payerId: "alex",
    category,
    date,
    shares: [{ userId: "alex", amountCents }],
  };
}

function budget(id, householdId, category, month, limitCents) {
  db.docs[`budgets/${id}`] = { householdId, category, month, limitCents };
}

function seed() {
  db.reset();
  db.docs["households/houseA"] = { name: "Apartment A", adminId: "alex", memberIds: ["alex"], inviteCode: "AAAAAAAA" };
  db.docs["households/houseB"] = { name: "Apartment B", adminId: "alex", memberIds: ["alex"], inviteCode: "BBBBBBBB" };

  // $150 of groceries and $60 of entertainment in November 2026
  expense("houseA", "Groceries", 9000, "2026-11-02");
  expense("houseA", "Groceries", 6000, "2026-11-08");
  expense("houseA", "Entertainment", 6000, "2026-11-05");
  expense("houseA", "Utilities", 4500, "2026-11-04");
  // Other months and another household, which should not count
  expense("houseA", "Groceries", 30000, "2026-10-20");
  expense("houseB", "Groceries", 50000, "2026-11-03");

  budget("b1", "houseA", "Groceries", "2026-11", 20000);
  // Saved in October, so it carries over to November
  budget("b2", "houseA", "Entertainment", "2026-10", 20000);
  // A limit of 0 means no budget
  budget("b3", "houseA", "Rent", "2026-11", 0);
  budget("b4", "houseB", "Groceries", "2026-11", 100000);
  budget("b5", "houseB", "Utilities", "2026-11", 100000);
}

function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    if (token === "alex-token") return { uid: "alex" };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

// Noon in Toronto on that day of November 2026
function setDay(day) {
  Date.now.mockReturnValue(new Date(`2026-11-${String(day).padStart(2, "0")}T17:00:00Z`).getTime());
}

async function ask(question) {
  const res = await request(app).post(PATH).set("Authorization", "Bearer alex-token").send({ question });
  expect(res.status).toBe(200);
  return res.body.answer;
}

describe("assistant budget function (HM19, #239 and #240)", () => {
  beforeEach(() => {
    authenticate();
    seed();
    fakeModel.calls.length = 0;
    jest.spyOn(Date, "now");
    setDay(10);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("offers category_budget with one required category", () => {
    const tool = TOOLS.find((item) => item.name === "category_budget");

    expect(tool.input_schema.required).toEqual(["category"]);
    expect(Object.keys(tool.input_schema.properties)).toEqual(["category"]);
    expect(tool.input_schema.properties.category.type).toBe("string");
  });

  it("HM19 test 1: $150 of a $200 Groceries budget by the 10th is likely to go over", async () => {
    expect(await ask(GROCERIES)).toBe(
      "The household has spent $150.00 of the $200.00 Groceries budget this month. "
      + "It is spending faster than the budget allows and is likely to go over it this month."
    );
  });

  it("HM19 test 2: $60 of a $200 Entertainment budget by the 15th is on track", async () => {
    setDay(15);

    expect(await ask(ENTERTAINMENT)).toBe(
      "The household has spent $60.00 of the $200.00 Entertainment budget this month, "
      + "so it is on track to stay within the budget."
    );
  });

  it("uses the date from the route, so the same spending is on track later in the month", async () => {
    // $150 by the 25th projects to $180, under $200
    setDay(25);

    expect(await ask(GROCERIES)).toMatch(/on track to stay within the budget/);
  });

  it.each([
    ["Are we over budget on utilities?", "Utilities", "$45.00"],
    ["How is the rent budget?", "Rent", "$0.00"],
  ])("gives the no-budget answer with no pace for \"%s\"", async (question, category, spent) => {
    const answer = await ask(question);

    expect(answer).toBe(`There is no budget for ${category} this month. The household has spent ${spent} on ${category} so far.`);
    expect(answer).not.toMatch(/on track|go over|of the/);
  });

  it("refuses an unknown category with the household's categories", async () => {
    expect(await ask("How is the yacht budget?")).toBe("Sorry, that isn't one of this household's categories. "
      + "The categories are Rent, Utilities, Groceries, Household, Entertainment and Other.");
  });

  it.each([
    "category as a number",
    "no category",
    "an extra argument",
  ])("refuses category_budget with %s", async (question) => {
    expect(await ask(question)).toBe(OUT_OF_SCOPE_ANSWER);
  });

  it("matches the spent and limit on Budget Progress", async () => {
    const progress = await request(app).get("/api/households/houseA/budget-progress").set("Authorization", "Bearer alex-token");
    const groceries = progress.body.categories.find((row) => row.category === "Groceries");

    expect(groceries).toMatchObject({ spentCents: 15000, limitCents: 20000 });
    expect(await ask(GROCERIES)).toContain("spent $150.00 of the $200.00 Groceries budget");
  });

  it("writes nothing to the database", async () => {
    const before = JSON.stringify(db.docs);

    await ask(GROCERIES);

    expect(db.writes).toEqual([]);
    expect(JSON.stringify(db.docs)).toBe(before);
  });
});
