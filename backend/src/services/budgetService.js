// Effective category limit for a month (dashboard, HM13, HM14, HM19).
// Saving writes only that month. A later month keeps the newest limit from
// that month or an earlier one until someone saves a new amount.
// A positive limitCents is the limit. 0, or no saved record, means no budget (null).
// Money stays in integer cents. A month is "YYYY-MM".

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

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

module.exports = { effectiveLimitCents };
