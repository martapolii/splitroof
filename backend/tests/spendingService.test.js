const {
  householdSpendingCents,
  spendingByCategory,
  spendingByMember,
} = require("../src/services/spendingService");

// HM18 (#242): spending totals for any month and category. Amounts are in cents.
// November 2026 has $120 of groceries ($70 + $50) and $80 of utilities.
// The October and December expenses must never count toward November.
const expenses = [
  {
    category: "Groceries",
    date: "2026-11-03",
    amountCents: 7000,
    shares: [
      { userId: "alex", amountCents: 3500 },
      { userId: "sam", amountCents: 3500 },
    ],
  },
  {
    category: "Groceries",
    date: "2026-11-20",
    amountCents: 5000,
    shares: [
      { userId: "alex", amountCents: 2500 },
      { userId: "sam", amountCents: 2500 },
    ],
  },
  {
    category: "Utilities",
    date: "2026-11-10",
    amountCents: 8000,
    shares: [
      { userId: "alex", amountCents: 4000 },
      { userId: "sam", amountCents: 4000 },
    ],
  },
  { category: "Groceries", date: "2026-10-31", amountCents: 9999, shares: [] },
  { category: "Groceries", date: "2026-12-01", amountCents: 1111, shares: [] },
];

describe("householdSpendingCents", () => {
  // HM18 test 1 in #203: $120 for groceries this month.
  it("gives $120 for groceries in November", () => {
    expect(householdSpendingCents(expenses, "2026-11", "Groceries")).toBe(12000);
  });

  it("gives $80 for utilities in November", () => {
    expect(householdSpendingCents(expenses, "2026-11", "Utilities")).toBe(8000);
  });

  it("gives the whole month when no category is given", () => {
    expect(householdSpendingCents(expenses, "2026-11")).toBe(20000);
  });

  it("works for any month, not only the current one", () => {
    expect(householdSpendingCents(expenses, "2026-10")).toBe(9999);
    expect(householdSpendingCents(expenses, "2026-12", "Groceries")).toBe(1111);
  });

  it("gives 0 for a category or month with no spending", () => {
    expect(householdSpendingCents(expenses, "2026-11", "Rent")).toBe(0);
    expect(householdSpendingCents(expenses, "2025-01")).toBe(0);
    expect(householdSpendingCents([], "2026-11")).toBe(0);
  });

  it("counts the last day of the month but not the first day of the next", () => {
    const edge = [
      { category: "Other", date: "2026-11-30", amountCents: 100, shares: [] },
      { category: "Other", date: "2026-12-01", amountCents: 900, shares: [] },
    ];

    expect(householdSpendingCents(edge, "2026-11")).toBe(100);
  });

  it("counts an expense with no category as Other", () => {
    const noCategory = [{ date: "2026-11-05", amountCents: 250, shares: [] }];

    expect(householdSpendingCents(noCategory, "2026-11", "Other")).toBe(250);
    expect(householdSpendingCents(noCategory, "2026-11", "Groceries")).toBe(0);
  });

  it.each([
    ["2026-13"],
    ["2026-1"],
    ["11-2026"],
    [""],
    [null],
  ])("rejects the month %j", (month) => {
    expect(() => householdSpendingCents(expenses, month))
      .toThrow(expect.objectContaining({ status: 400 }));
  });

  it("rejects expenses that are not a list", () => {
    expect(() => householdSpendingCents(null, "2026-11"))
      .toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe("spendingByCategory", () => {
  it("lists each category's total for the month, sorted by name", () => {
    expect(spendingByCategory(expenses, "2026-11")).toEqual([
      { category: "Groceries", totalCents: 12000 },
      { category: "Utilities", totalCents: 8000 },
    ]);
  });

  it("adds up to the whole month's total", () => {
    const total = spendingByCategory(expenses, "2026-11")
      .reduce((sum, row) => sum + row.totalCents, 0);

    expect(total).toBe(householdSpendingCents(expenses, "2026-11"));
  });

  it("is empty for a month with no spending", () => {
    expect(spendingByCategory(expenses, "2025-01")).toEqual([]);
  });
});

describe("spendingByMember", () => {
  it("adds up each member's shares by month and category", () => {
    const usernames = new Map([["alex", "Alex"]]);

    expect(spendingByMember(expenses, "2026-11", usernames)).toEqual([
      {
        uid: "alex",
        username: "Alex",
        totalCents: 10000,
        categories: [
          { category: "Groceries", totalCents: 6000 },
          { category: "Utilities", totalCents: 4000 },
        ],
      },
      {
        // sam is not in the usernames map, so the uid is shown instead
        uid: "sam",
        username: "sam",
        totalCents: 10000,
        categories: [
          { category: "Groceries", totalCents: 6000 },
          { category: "Utilities", totalCents: 4000 },
        ],
      },
    ]);
  });

  it("skips zero shares and reads a share saved with memberId", () => {
    const mixed = [{
      category: "Household",
      date: "2026-11-02",
      amountCents: 600,
      shares: [
        { memberId: "pat", amountCents: 600 },
        { userId: "alex", amountCents: 0 },
      ],
    }];

    expect(spendingByMember(mixed, "2026-11")).toEqual([
      {
        uid: "pat",
        username: "pat",
        totalCents: 600,
        categories: [{ category: "Household", totalCents: 600 }],
      },
    ]);
  });
});
