const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// HM18 (#243). Its own fake model: the question decides what the "model" picks.
jest.mock("../src/services/assistantModel", () => {
  const spending = (input) => ({ name: "household_spending", input });
  const picks = {
    "How much did we spend on groceries this month?": spending({ category: "groceries" }),
    "How much did we spend in September?": spending({ month: "September" }),
    "How much did we spend this month?": spending({}),
    "How much did we spend on rent in October?": spending({ category: "RENT", month: "2026-10" }),
    "How much did we spend in January?": spending({ month: "January" }),
    "How much did we spend in December?": spending({ month: "december" }),
    "How much did we spend in December 2026?": spending({ month: "December 2026" }),
    "How much did we spend on other things?": spending({ category: "Other" }),
    "How much did we spend on pet food?": spending({ category: "pets" }),
    "How much did we spend in Smarch?": spending({ month: "Smarch" }),
    "How much did we spend in month 13?": spending({ month: "2026-13" }),
    "How much did we spend last month?": spending({ month: "last month" }),
    "How much did we spend on yachts?": spending({ category: "Yachts" }),
    "How much did we spend on nothing?": spending({ category: "" }),
    "category as a number": spending({ category: 5 }),
    "month as a number": spending({ month: 9 }),
    "an extra argument": spending({ category: "Groceries", householdId: "houseB" }),
    "arguments not an object": spending("groceries"),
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
const { OUT_OF_SCOPE_ANSWER, BAD_MONTH_ANSWER, TOOLS, monthFrom } = require("../src/services/assistantService");

const PATH = "/api/households/houseA/assistant";
// Noon in Toronto on November 20, 2026
const NOV_20 = new Date("2026-11-20T17:00:00Z");

let nextExpense = 1;
function expense(householdId, category, amountCents, date) {
  db.docs[`expenses/x${nextExpense++}`] = {
    householdId,
    amountCents,
    payerId: "alex",
    ...(category ? { category } : {}),
    date,
    shares: [{ userId: "alex", amountCents }],
  };
}

function seed() {
  db.reset();
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex", "sam"],
    inviteCode: "AAAAAAAA",
    customCategories: ["Pets"],
  };
  db.docs["households/houseB"] = { name: "Apartment B", adminId: "alex", memberIds: ["alex"], inviteCode: "BBBBBBBB" };
  db.docs["users/alex"] = { username: "Alex", currentHouseholdId: "houseA" };

  // November 2026: $120 of groceries, plus rent and pets
  expense("houseA", "Groceries", 7000, "2026-11-03");
  expense("houseA", "Groceries", 5000, "2026-11-18");
  expense("houseA", "Rent", 150000, "2026-11-01");
  expense("houseA", "Pets", 2500, "2026-11-09");
  expense("houseA", null, 1000, "2026-11-11");
  // September 2026: $2,700 in total
  expense("houseA", "Rent", 200000, "2026-09-01");
  expense("houseA", "Groceries", 50000, "2026-09-12");
  expense("houseA", "Utilities", 20000, "2026-09-30");
  // October 2026
  expense("houseA", "Rent", 180000, "2026-10-01");
  // January in two years, so the test can tell which January was used
  expense("houseA", "Utilities", 8000, "2026-01-10");
  expense("houseA", "Utilities", 3000, "2025-01-10");
  // December in two years, one of them after this month
  expense("houseA", "Groceries", 4000, "2025-12-05");
  expense("houseA", "Groceries", 99900, "2026-12-02");
  // Another household, which should never be counted
  expense("houseB", "Groceries", 77700, "2026-11-05");
}

function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    if (token === "alex-token") return { uid: "alex" };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

async function ask(question) {
  const res = await request(app).post(PATH).set("Authorization", "Bearer alex-token").send({ question });
  expect(res.status).toBe(200);
  return res.body.answer;
}

describe("assistant spending function (HM18, #243)", () => {
  beforeEach(() => {
    authenticate();
    seed();
    fakeModel.calls.length = 0;
    jest.spyOn(Date, "now").mockReturnValue(NOV_20.getTime());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("offers household_spending with category and month both optional", () => {
    const tool = TOOLS.find((item) => item.name === "household_spending");

    expect(tool.input_schema.required).toEqual([]);
    expect(Object.keys(tool.input_schema.properties)).toEqual(["category", "month"]);
    expect(tool.input_schema.properties.category.type).toBe("string");
    expect(tool.input_schema.properties.month.type).toBe("string");
  });

  it("HM18 test 1: says $120 for $120 of groceries this month", async () => {
    expect(await ask("How much did we spend on groceries this month?"))
      .toBe("The household spent $120.00 on Groceries this month.");
  });

  it("HM18 test 2: says $2,700 for September expenses totalling $2,700", async () => {
    expect(await ask("How much did we spend in September?"))
      .toBe("The household spent $2,700.00 in September 2026.");
  });

  it("gives the whole household total for this month when nothing is named", async () => {
    // 7000 + 5000 + 150000 + 2500 + 1000, and nothing from houseB
    expect(await ask("How much did we spend this month?")).toBe("The household spent $1,655.00 this month.");
  });

  it("takes a category and a month together, matching the category without caring about case", async () => {
    expect(await ask("How much did we spend on rent in October?"))
      .toBe("The household spent $1,800.00 on Rent in October 2026.");
  });

  it("matches the household's custom categories and counts expenses with no category as Other", async () => {
    expect(await ask("How much did we spend on pet food?")).toBe("The household spent $25.00 on Pets this month.");
    expect(await ask("How much did we spend on other things?")).toBe("The household spent $10.00 on Other this month.");
  });

  it("takes a month with no year as the latest one that isn't after this month", async () => {
    expect(await ask("How much did we spend in January?")).toBe("The household spent $80.00 in January 2026.");
    expect(await ask("How much did we spend in December?")).toBe("The household spent $40.00 in December 2025.");
  });

  it("uses the year when one is given with the month name", async () => {
    expect(await ask("How much did we spend in December 2026?")).toBe("The household spent $999.00 in December 2026.");
  });

  it.each([
    "How much did we spend in Smarch?",
    "How much did we spend in month 13?",
    "How much did we spend last month?",
  ])("gives the fixed bad-month answer for \"%s\"", async (question) => {
    expect(await ask(question)).toBe(BAD_MONTH_ANSWER);
  });

  it.each([
    "How much did we spend on yachts?",
    "How much did we spend on nothing?",
  ])("gives a fixed answer listing the household's categories for \"%s\"", async (question) => {
    const answer = await ask(question);

    expect(answer).toBe("Sorry, that isn't one of this household's categories. "
      + "The categories are Rent, Utilities, Groceries, Household, Entertainment, Other and Pets.");
    expect(answer).not.toMatch(/yachts/i);
  });

  it.each([
    "category as a number",
    "month as a number",
    "an extra argument",
    "arguments not an object",
  ])("refuses household_spending with %s", async (question) => {
    expect(await ask(question)).toBe(OUT_OF_SCOPE_ANSWER);
  });

  it("matches the dashboard's spending for this month", async () => {
    const dashboard = await request(app).get("/api/households/current").set("Authorization", "Bearer alex-token");
    const groceries = dashboard.body.byCategory.find((row) => row.category === "Groceries");

    expect(dashboard.status).toBe(200);
    expect(groceries.totalCents).toBe(12000);
    expect(dashboard.body.spentCents).toBe(165500);
    expect(await ask("How much did we spend on groceries this month?")).toContain("$120.00");
    expect(await ask("How much did we spend this month?")).toContain("$1,655.00");
  });

  it("works out the month in Toronto time", async () => {
    // 10 PM on November 30 in Toronto, already December 1 in UTC
    Date.now.mockReturnValue(new Date("2026-12-01T03:00:00Z").getTime());

    expect(await ask("How much did we spend on groceries this month?"))
      .toBe("The household spent $120.00 on Groceries this month.");
    expect(await ask("How much did we spend in December?")).toBe("The household spent $40.00 in December 2025.");
  });
});

describe("monthFrom", () => {
  it.each([
    ["September", "2026-09"],
    ["september", "2026-09"],
    ["Sept", "2026-09"],
    ["Sep.", "2026-09"],
    ["November", "2026-11"],
    ["January", "2026-01"],
    ["December", "2025-12"],
    ["September 2025", "2025-09"],
    ["2026-09", "2026-09"],
    [" 2027-02 ", "2027-02"],
  ])("reads %j in November 2026 as %s", (text, month) => {
    expect(monthFrom(text, NOV_20)).toBe(month);
  });

  it.each(["", "Smarch", "ma", "2026-13", "2026-9", "13", "last month", "Sept 26"])("can't read %j", (text) => {
    expect(monthFrom(text, NOV_20)).toBeNull();
  });
});
