const { effectiveLimitCents, budgetStatus } = require("../src/services/budgetService");

// $200 is 20000 cents. Saving writes only that month, so a new month keeps
// the last saved limit until someone saves a different one.
const novemberLimit = {
  category: "Groceries",
  month: "2026-11",
  limitCents: 20000,
};

describe("effectiveLimitCents", () => {
  it("gives November's $200 in December when nothing newer is saved", () => {
    expect(effectiveLimitCents([novemberLimit], "Groceries", "2026-12")).toBe(20000);
  });

  it("gives no budget in December or January when December was saved as 0", () => {
    const budgets = [
      novemberLimit,
      { category: "Groceries", month: "2026-12", limitCents: 0 },
    ];

    expect(effectiveLimitCents(budgets, "Groceries", "2026-12")).toBeNull();
    expect(effectiveLimitCents(budgets, "Groceries", "2027-01")).toBeNull();
  });

  it("gives the limit saved for the month itself", () => {
    expect(effectiveLimitCents([novemberLimit], "Groceries", "2026-11")).toBe(20000);
  });

  it("gives no budget when nothing was saved for that category on or before the month", () => {
    expect(effectiveLimitCents([novemberLimit], "Groceries", "2026-10")).toBeNull();
    expect(effectiveLimitCents([], "Groceries", "2026-12")).toBeNull();
    expect(effectiveLimitCents([novemberLimit], "Rent", "2026-12")).toBeNull();
  });

  it("uses the newest saved month and ignores a later month", () => {
    const budgets = [
      { category: "Groceries", month: "2026-10", limitCents: 5000 },
      novemberLimit,
      { category: "Groceries", month: "2027-01", limitCents: 100 },
    ];

    expect(effectiveLimitCents(budgets, "Groceries", "2026-12")).toBe(20000);
    expect(effectiveLimitCents(budgets, "Groceries", "2026-10")).toBe(5000);
  });

  it.each([["2026-13"], ["2026-1"], ["11-2026"], [""], [null]])(
    "rejects the month %j",
    (month) => {
      expect(() => effectiveLimitCents([novemberLimit], "Groceries", month))
        .toThrow(expect.objectContaining({ status: 400 }));
    }
  );

  it("rejects budgets that are not a list", () => {
    expect(() => effectiveLimitCents(null, "Groceries", "2026-11"))
      .toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe("budgetStatus", () => {
  const budgets = [novemberLimit];
  const expenses = [
    { category: "Groceries", date: "2026-11-15", amountCents: 12000 },
    { category: "Groceries", date: "2026-10-31", amountCents: 5000 },
  ];

  it("gives $120 spent and $80 left of the $200 Groceries limit", () => {
    const groceries = budgetStatus(expenses, budgets, "2026-11")
      .find((row) => row.category === "Groceries");

    expect(groceries).toEqual({
      category: "Groceries",
      spentCents: 12000,
      limitCents: 20000,
      leftCents: 8000,
    });
  });

  it("keeps last month's limit and starts a new month at $0 spent", () => {
    const groceries = budgetStatus(expenses, budgets, "2026-12")
      .find((row) => row.category === "Groceries");

    expect(groceries).toEqual({
      category: "Groceries",
      spentCents: 0,
      limitCents: 20000,
      leftCents: 20000,
    });
  });
});
