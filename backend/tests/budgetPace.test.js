const { budgetPace } = require("../src/services/budgetService");

// $200 is 20000 cents. Noon UTC is the same day in Toronto.
describe("budgetPace", () => {
  it("says $150 of a $200 budget by the 10th is likely to go over", () => {
    expect(budgetPace(15000, 20000, new Date("2026-11-10T12:00:00Z"))).toEqual({
      status: "likely-over",
      projectedCents: 45000,
      daysGone: 10,
      daysInMonth: 30,
    });
  });

  it("says $60 of a $200 budget by the 15th is on track", () => {
    expect(budgetPace(6000, 20000, new Date("2026-11-15T12:00:00Z"))).toEqual({
      status: "on-track",
      projectedCents: 12000,
      daysGone: 15,
      daysInMonth: 30,
    });
  });

  it("gives no pace when the category has no limit", () => {
    expect(budgetPace(15000, null, new Date("2026-11-10T12:00:00Z")))
      .toEqual({ status: "no-limit" });
  });

  it("treats a limit of 0 as no limit, the same as effectiveLimitCents", () => {
    expect(budgetPace(15000, 0, new Date("2026-11-10T12:00:00Z")))
      .toEqual({ status: "no-limit" });
  });

  it("uses the whole month on the last day", () => {
    expect(budgetPace(19000, 20000, new Date("2026-12-31T12:00:00Z"))).toEqual({
      status: "on-track",
      projectedCents: 19000,
      daysGone: 31,
      daysInMonth: 31,
    });
  });

  it("uses the Toronto day just after midnight UTC", () => {
    // 2026-12-01 02:00 UTC is still Nov 30 at 9 PM in Toronto.
    expect(budgetPace(20100, 20000, new Date("2026-12-01T02:00:00Z"))).toEqual({
      status: "likely-over",
      projectedCents: 20100,
      daysGone: 30,
      daysInMonth: 30,
    });
  });

  it("rounds the projection to a whole cent", () => {
    // 1000 * 30 / 7 is 4285.71...
    expect(budgetPace(1000, 20000, new Date("2026-11-07T12:00:00Z")).projectedCents).toBe(4286);
  });

  it.each([[-1], [10.5], ["150"]])("rejects spent %j", (spent) => {
    expect(() => budgetPace(spent, 20000, new Date("2026-11-10T12:00:00Z")))
      .toThrow(expect.objectContaining({ status: 400 }));
  });

  it("rejects an invalid date", () => {
    expect(() => budgetPace(15000, 20000, new Date("not a date")))
      .toThrow(expect.objectContaining({ status: 400 }));
  });
});
