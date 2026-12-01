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

// Every default category, in the same order as the budget screens.
function budgetStatus(expenses, budgets, month) {
  return CATEGORIES.map((category) => categoryBudget(expenses, budgets, category, month));
}

module.exports = { effectiveLimitCents, categoryBudget, budgetStatus };
