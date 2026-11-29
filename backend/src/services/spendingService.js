// HM18 (#242): how much the household spent in any month, and in any category.
// The dashboard (GET /current) and the assistant both call this, so they show the
// same numbers. Moved out of the dashboard route; the amounts are unchanged.
// A month is "YYYY-MM" and matches the first part of an expense's date
// ("2026-11-15" is in "2026-11"). Money stays in integer cents.

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

// A saved share names its person with userId, or memberId in older data.
function shareUserId(share) {
  if (typeof share?.userId === "string" && share.userId.trim()) return share.userId.trim();
  if (typeof share?.memberId === "string" && share.memberId.trim()) return share.memberId.trim();
  return "";
}

// An expense without a category counts as "Other".
function categoryOf(expense) {
  return expense.category || "Other";
}

function expensesInMonth(expenses, month) {
  if (!Array.isArray(expenses)) {
    throw badRequest("Expenses must be a list.");
  }
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw badRequest("Month must look like 2026-11.");
  }
  return expenses.filter((expense) => String(expense?.date || "").startsWith(`${month}-`));
}

function toCategoryRows(totals) {
  return [...totals]
    .map(([category, totalCents]) => ({ category, totalCents }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

// Household total for a month. Pass a category to count only that category.
function householdSpendingCents(expenses, month, category) {
  let monthly = expensesInMonth(expenses, month);
  if (category !== undefined) {
    monthly = monthly.filter((expense) => categoryOf(expense) === category);
  }
  return monthly.reduce((sum, expense) => sum + expense.amountCents, 0);
}

// One row per category that had spending in the month, sorted by category name.
function spendingByCategory(expenses, month) {
  const totals = new Map();
  for (const expense of expensesInMonth(expenses, month)) {
    const category = categoryOf(expense);
    totals.set(category, (totals.get(category) || 0) + expense.amountCents);
  }
  return toCategoryRows(totals);
}

// What each member's saved shares add up to in the month, with a category breakdown.
// usernames is a Map of uid to username; a member missing from it shows their uid.
function spendingByMember(expenses, month, usernames = new Map()) {
  const memberTotals = new Map();

  for (const expense of expensesInMonth(expenses, month)) {
    const category = categoryOf(expense);

    for (const share of Array.isArray(expense.shares) ? expense.shares : []) {
      if (share.amountCents === 0) continue;

      const uid = shareUserId(share);
      const member = memberTotals.get(uid) || { totalCents: 0, categories: new Map() };

      member.totalCents += share.amountCents;
      member.categories.set(category, (member.categories.get(category) || 0) + share.amountCents);
      memberTotals.set(uid, member);
    }
  }

  return [...memberTotals]
    .map(([uid, member]) => ({
      uid,
      username: usernames.get(uid) || uid,
      totalCents: member.totalCents,
      categories: toCategoryRows(member.categories),
    }))
    .sort((a, b) => a.uid.localeCompare(b.uid));
}

module.exports = { householdSpendingCents, spendingByCategory, spendingByMember };