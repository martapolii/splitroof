// Effective category limit for a month (dashboard, HM13, HM14, HM19).
// Saving writes only that month. A later month keeps the newest limit from
// that month or an earlier one until someone saves a new amount.
// A positive limitCents is the limit. 0, or no saved record, means no budget (null).
// Money stays in integer cents. A month is "YYYY-MM".
//
// budgetStatus (HM14) is spent, that limit, and what is left for each category.
// Spent is the household total of expenses dated in the month. The month string
// is the Toronto month from the route (the same "YYYY-MM" as torontoMonth).

const { householdSpendingCents } = require("./spendingService");

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

// Same six names as households.js, frontend/src/categories.js, and docs/data-model.md.
const CATEGORIES = ["Rent", "Utilities", "Groceries", "Household", "Entertainment", "Other"];

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function effectiveLimitCents(budgets, category, month) {
  if (!Array.isArray(budgets)) {
    throw badRequest("Budgets must be a list.");
  }
  if (typeof category !== "string" || !category.trim()) {
    throw badRequest("Category is required.");
  }
  if (typeof month !== "string" || !MONTH.test(month)) {
    throw badRequest("Month must look like 2026-11.");
  }

  let latest = null;

  for (const budget of budgets) {
    if (!budget || budget.category !== category) continue;
    if (typeof budget.month !== "string" || !MONTH.test(budget.month)) continue;
    if (budget.month > month) continue;
    if (!latest || budget.month >= latest.month) latest = budget;
  }

  if (!latest) return null;

  const limitCents = latest.limitCents;
  if (!Number.isSafeInteger(limitCents) || limitCents < 0) {
    throw badRequest("A budget limit must be a non-negative whole number of cents.");
  }
  if (limitCents === 0) return null;
  return limitCents;
}

// One category: spent this month, the effective limit, and what is left.
// No limit means leftCents is null. Over the limit, leftCents is negative.
function categoryBudget(expenses, budgets, category, month) {
  const limitCents = effectiveLimitCents(budgets, category, month);
  const spentCents = householdSpendingCents(expenses, month, category);
  return {
    category,
    spentCents,
    limitCents,
    leftCents: limitCents === null ? null : limitCents - spentCents,
  };
}

// Include the household's custom categories in budget status (#247)
function budgetStatus(expenses, budgets, month, categories = CATEGORIES) {
  return categories.map((category) =>
    categoryBudget(expenses, budgets, category, month)
  );
}

// Pace for one category (HM19): spent so far, projected to the end of the month.
// The day and the month length are Toronto time, the same as torontoMonth.
// A projection over the limit is likely to go over. No limit (null, or 0 like
// effectiveLimitCents) means no pace.
function torontoDay(today) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(today);
  const value = (type) => Number(parts.find((part) => part.type === type).value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

function budgetPace(spentCents, limitCents, today) {
  if (!Number.isSafeInteger(spentCents) || spentCents < 0) {
    throw badRequest("Spent must be a non-negative whole number of cents.");
  }
  if (limitCents !== null && (!Number.isSafeInteger(limitCents) || limitCents < 0)) {
    throw badRequest("A budget limit must be a non-negative whole number of cents.");
  }
  if (!(today instanceof Date) || Number.isNaN(today.getTime())) {
    throw badRequest("Today must be a valid date.");
  }

  if (limitCents === null || limitCents === 0) return { status: "no-limit" };

  const { year, month, day } = torontoDay(today);
  // Day 0 of the next month is the last day of this one.
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const projectedCents = Math.round((spentCents * daysInMonth) / day);

  return {
    status: projectedCents > limitCents ? "likely-over" : "on-track",
    projectedCents,
    daysGone: day,
    daysInMonth,
  };
}

module.exports = { effectiveLimitCents, categoryBudget, budgetStatus, budgetPace, torontoDay };
