const crypto = require("crypto");
const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { requireHouseholdMember } = require("../middleware/household");
const { debtsBetweenMembers } = require("../services/debtService");
const { splitEqualExpense, percentageSharesInCents } = require("../services/splitService");
const { runningBalances } = require("../services/balanceService");
const { suggestedPayments } = require("../services/suggestedService");
const { sharesOwedToUser } = require("../services/owedService");
const { householdSpendingCents, spendingByCategory, spendingByMember } = require("../services/spendingService");
const { budgetStatus } = require("../services/budgetService");
const { answerQuestion, UNAVAILABLE_ERROR } = require("../services/assistantService");

const router = express.Router();
// Every household route requires a signed-in user. Putting this here means any
// route added to this file later (like /current) is protected automatically.
router.use(requireAuth);
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function db() {
  return require("../config/firebase");
}

function inviteCode() {
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i += 1) {
    code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  }
  return code;
}

async function uniqueInviteCode() {
  let code = inviteCode();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const taken = await db().collection("households").where("inviteCode", "==", code).limit(1).get();
    if (taken.empty) return code;
    code = inviteCode();
  }
  return code;
}

function householdBody(id, data) {
  return {
    id,
    name: data.name,
    adminId: data.adminId,
    memberIds: data.memberIds,
    inviteCode: data.inviteCode,
  };
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Creating another household does not remove the user from households they already belong to.
async function createHousehold(req, res, next) {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!name) {
      return res.status(400).json({ error: "Household name is required" });
    }

    const ref = db().collection("households").doc();
    const household = {
      name,
      adminId: req.user.uid,
      memberIds: [req.user.uid],
      inviteCode: await uniqueInviteCode(),
    };
    await ref.set(household);
    await db().collection("users").doc(req.user.uid).set(
      { currentHouseholdId: ref.id },
      { merge: true }
    );
    return res.status(201).json(householdBody(ref.id, household));
  } catch (err) {
    return next(err);
  }
}

// No membership check: the code is what lets a non-member in.
// Reads and writes run in one transaction so overlapping joins cannot drop a member.
async function joinHousehold(req, res, next) {
  try {
    const inviteCodeValue = typeof req.body?.inviteCode === "string" ? req.body.inviteCode.trim().toUpperCase() : "";
    if (!inviteCodeValue) {
      return res.status(400).json({ error: "Invite code is required" });
    }

    const household = await db().runTransaction(async (transaction) => {
      const found = await transaction.get(
        db().collection("households").where("inviteCode", "==", inviteCodeValue).limit(1)
      );
      if (found.empty) {
        throw httpError(404, "Invite code is not valid");
      }

      const doc = found.docs[0];
      const data = doc.data() || {};
      const userRef = db().collection("users").doc(req.user.uid);
      await transaction.get(userRef);

      const memberIds = Array.isArray(data.memberIds) ? data.memberIds : [];
      if (memberIds.includes(req.user.uid)) {
        transaction.set(userRef, { currentHouseholdId: doc.id }, { merge: true });
        return householdBody(doc.id, { ...data, memberIds });
      }

      if (memberIds.length >= 6) {
        throw httpError(400, "This household is full");
      }

      const nextMembers = [...memberIds, req.user.uid];
      transaction.update(db().collection("households").doc(doc.id), { memberIds: nextMembers });
      transaction.set(userRef, { currentHouseholdId: doc.id }, { merge: true });
      return householdBody(doc.id, { ...data, memberIds: nextMembers });
    });

    return res.json(household);
  } catch (err) {
    return next(err);
  }
}

function getHousehold(req, res) {
  res.json(householdBody(req.household.id, req.household));
}

async function loadCurrentHousehold(req, res, next) {
  try {
    const snap = await db().collection("users").doc(req.user.uid).get();
    const profile = snap.data() || {};
    res.locals.currentUser = {
      uid: req.user.uid,
      username: profile.username || req.user.uid,
    };

    if (profile.currentHouseholdId == null) {
      return res.json({ user: res.locals.currentUser, household: null, members: [] });
    }
    if (typeof profile.currentHouseholdId !== "string" ||
        !profile.currentHouseholdId.trim() || profile.currentHouseholdId.includes("/")) {
      throw httpError(500, "Stored current household ID is invalid");
    }

    // The existing membership middleware reads this ID after authentication.
    req.params.householdId = profile.currentHouseholdId;
    return next();
  } catch (err) {
    return next(err);
  }
}

// "YYYY-MM" for this month in Toronto time. The server runs on UTC, so without
// the time zone the last evening of the month would already count as next month
function torontoMonth(now = new Date(Date.now())) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year").value;
  const month = parts.find((part) => part.type === "month").value;
  return `${year}-${month}`;
}

async function getCurrentHousehold(req, res, next) {
  try {
    const members = await Promise.all(req.household.memberIds.map(async (uid) => {
      if (uid === req.user.uid) {
        return res.locals.currentUser;
      }
      const snap = await db().collection("users").doc(uid).get();
      return { uid, username: snap.data()?.username || uid };
    }));

    // dashboard numbers (#93): this month's spending and the user's running balance
    const snap = await db()
      .collection("expenses")
      .where("householdId", "==", req.household.id)
      .get();
    const expenses = snap.docs.map((doc) => doc.data());
    const month = torontoMonth();

    // The spending totals come from the spending service, so the dashboard and the
    // assistant use the same numbers (HM18, #242). All three use the same Toronto
    // month (#141).
    const usernames = new Map(members.map(({ uid, username }) => [uid, username]));
    const spentCents = householdSpendingCents(expenses, month);
    const byCategory = spendingByCategory(expenses, month);
    const byMember = spendingByMember(expenses, month, usernames);

    // Each category's budget status for this month, from the same budget service as
    // Budget Progress (HM14, #226), so both show the same numbers. The 90% and 100%
    // warnings are worked out by the frontend from these numbers, the same way as on
    // the Budget Progress page.
    const budgetSnap = await db()
      .collection("budgets")
      .where("householdId", "==", req.household.id)
      .get();
    const categoryBudgets = budgetStatus(
      expenses,
      budgetSnap.docs.map((doc) => doc.data()),
      month,
      categoriesFor(req.household)
    );

    // Recorded payments count in the balance too (#205)
    const settlements = await loadSettlements(req.household.id);
    const mine = runningBalances(req.household.memberIds, expenses, settlements)
      .find((row) => row.userId === req.user.uid);

    return res.json({
      user: res.locals.currentUser,
      household: householdBody(req.household.id, req.household),
      members,
      month,
      spentCents,
      byCategory,
      byMember,
      budgetStatus: categoryBudgets,
      balanceCents: mine ? mine.balanceCents : 0,
    });
  } catch (err) {
    return next(err);
  }
}

// How many expenses the "recent expenses" list returns.
const RECENT_EXPENSE_LIMIT = 50;

// Same six names as frontend/src/categories.js and docs/data-model.md.
const CATEGORIES = ["Rent", "Utilities", "Groceries", "Household", "Entertainment", "Other"];

// The category picker and save routes use the same household list (#247)
function categoriesFor(household) {
  return [...CATEGORIES, ...(household.customCategories ?? [])];
}

function getCategories(req, res) {
  return res.json({ categories: categoriesFor(req.household) });
}

function validateCategory(category, household) {
  if (!category) {
    throw httpError(400, "Category is required");
  }
  if (!categoriesFor(household).includes(category)) {
    throw httpError(400, "Category is not one of the approved categories");
  }
}

// Save unique custom categories for the Household Admin (#246)
async function addCustomCategory(req, res, next) {
  try {
    const ref = db().collection("households").doc(req.household.id);
    const customCategories = await db().runTransaction(async (transaction) => {
      const snap = await transaction.get(ref);
      if (!snap.exists) {
        throw httpError(404, "Household not found");
      }

      const household = snap.data();
      if (household.adminId !== req.user.uid) {
        throw httpError(403, "Only the Household Admin can add categories");
      }

      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      if (!name) {
        throw httpError(400, "Category name is required");
      }

      const existing = household.customCategories ?? [];
      const duplicate = [...CATEGORIES, ...existing].some(
        (category) => category.toLowerCase() === name.toLowerCase()
      );
      if (duplicate) {
        throw httpError(409, "A category with that name already exists");
      }

      const updated = [...existing, name];
      transaction.update(ref, { customCategories: updated });
      return updated;
    });

    return res.status(201).json({ customCategories });
  } catch (err) {
    return next(err);
  }
}

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function shareUserId(share) {
  if (typeof share?.userId === "string" && share.userId.trim()) return share.userId.trim();
  if (typeof share?.memberId === "string" && share.memberId.trim()) return share.memberId.trim();
  return "";
}

function customShares(rawShares, memberIds, amountCents, payerId) {
  if (!Array.isArray(rawShares) || rawShares.length === 0) {
    throw httpError(400, "Custom split needs a share for each person");
  }

  const byPercent = rawShares.some((share) => share?.percent !== undefined);
  const seen = new Set();
  const shares = rawShares.map((share) => {
    const userId = shareUserId(share);
    const cents = share?.amountCents;
    if (!userId || !memberIds.includes(userId)) {
      throw httpError(400, "Every person in the split must belong to this household");
    }
    if (seen.has(userId)) {
      throw httpError(400, "Each person can only appear once in the split");
    }
    seen.add(userId);
    if (byPercent) {
      if (cents !== undefined || !Number.isInteger(share.percent) || share.percent < 0 || share.percent > 100) {
        throw httpError(400, "Use a whole percent from 0 to 100 for each share, without amountCents");
      }
      return { userId, percent: share.percent };
    }
    if (!Number.isSafeInteger(cents) || cents < 0) {
      throw httpError(400, "Each share must be a whole number of cents");
    }
    return { userId, amountCents: cents };
  });

  if (byPercent) return percentageSharesInCents(amountCents, shares, payerId);

  const total = shares.reduce((sum, share) => sum + share.amountCents, 0);
  if (total !== amountCents) {
    throw httpError(400, "Shares must add up to the expense amount");
  }
  return shares;
}

function equalShares(amountCents, memberIds, payerId, householdMemberIds) {
  if (!Array.isArray(memberIds) || memberIds.length === 0) {
    throw httpError(400, "Select at least one member for the split");
  }
  for (const id of memberIds) {
    if (!householdMemberIds.includes(id)) {
      throw httpError(400, "Every person in the split must belong to this household");
    }
  }

  // The split engine labels people memberId. Firestore stores userId.
  return splitEqualExpense(amountCents, memberIds, payerId).map((share) => ({
    userId: share.memberId,
    amountCents: share.amountCents,
  }));
}

function expenseFromBody(body, household, createdBy) {
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const category = typeof body?.category === "string" ? body.category.trim() : "";
  const date = typeof body?.date === "string" ? body.date.trim() : "";
  const payerId = typeof body?.payerId === "string" ? body.payerId.trim() : "";
  const split = body?.split;
  const amountCents = body?.amountCents;

  validateCategory(category, household);

  if (!description) {
    throw httpError(400, "Description is required");
  }
  if (!isCalendarDate(date)) {
    throw httpError(400, "Date must be YYYY-MM-DD");
  }
  if (!Number.isSafeInteger(amountCents) || amountCents < 1) {
    throw httpError(400, "Amount must be a whole number of cents greater than zero");
  }
  if (!payerId || !household.memberIds.includes(payerId)) {
    throw httpError(400, "The payer must be a member of this household");
  }
  if (split !== "equal" && split !== "custom") {
    throw httpError(400, "Split must be equal or custom");
  }

  const shares = split === "equal"
    ? equalShares(amountCents, body.memberIds, payerId, household.memberIds)
    : customShares(body.shares, household.memberIds, amountCents, payerId);

  return {
    householdId: household.id,
    createdBy,
    amountCents,
    description,
    date,
    payerId,
    category,
    split,
    shares,
  };
}

// Returns each member's uid and username so the frontend can fill the payer and
// split-member pickers. Email is left out on purpose; the form does not need it.
async function getMembers(req, res, next) {
  try {
    const memberIds = req.household.memberIds;
    const snaps = await Promise.all(
      memberIds.map((uid) => db().collection("users").doc(uid).get())
    );
    const members = snaps.map((snap, index) => ({
      uid: memberIds[index],
      username: snap.exists ? snap.data().username ?? null : null,
    }));
    return res.json(members);
  } catch (err) {
    return next(err);
  }
}

// Returns this household's most recent expenses, newest first.
// We filter by householdId only and sort in code, because asking Firestore to
// filter and sort on different fields needs a composite index set up in the console.
async function getExpenses(req, res, next) {
  try {
    const snap = await db()
      .collection("expenses")
      .where("householdId", "==", req.household.id)
      .get();
    const expenses = snap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
      .slice(0, RECENT_EXPENSE_LIMIT);
    return res.json(expenses);
  } catch (err) {
    return next(err);
  }
}

// Saves one expense. Equal splits are calculated with the split engine.
// Custom splits keep the shares HM8 already calculated.
async function createExpense(req, res, next) {
  try {
    const expense = expenseFromBody(req.body, req.household, req.user.uid);
    const ref = db().collection("expenses").doc();
    await ref.set(expense);
    return res.status(201).json({ id: ref.id, ...expense });
  } catch (err) {
    return next(err);
  }
}

// Payments recorded in this household (BH2, #206). The list is empty until the
// settlement API (#84) starts saving them, so amounts do not change before then.
async function loadSettlements(householdId) {
  const snap = await db()
    .collection("settlements")
    .where("householdId", "==", householdId)
    .get();
  return snap.docs.map((doc) => doc.data());
}

async function loadUsernames(ids) {
  const entries = await Promise.all([...new Set(ids)].map(async (uid) => {
    const user = await db().collection("users").doc(uid).get();
    return [uid, user.data()?.username || uid];
  }));
  return new Map(entries);
}

// Who owes whom, between any two members (HA6, #78). Built from the saved shares,
// with recorded payments taken off the debt between their payer and receiver (#206).
async function getDebts(req, res, next) {
  try {
    const snap = await db()
      .collection("expenses")
      .where("householdId", "==", req.household.id)
      .get();
    const settlements = await loadSettlements(req.household.id);
    const debts = debtsBetweenMembers(snap.docs.map((doc) => doc.data()), settlements);

    const usernames = await loadUsernames(debts.flatMap(debt => [debt.fromUserId, debt.toUserId]));

    return res.json({
      debts: debts.map((debt) => ({
        fromUserId: debt.fromUserId,
        fromUsername: usernames.get(debt.fromUserId),
        toUserId: debt.toUserId,
        toUsername: usernames.get(debt.toUserId),
        amountCents: debt.amountCents,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

// Use all household expenses and recorded settlements for both balance routes.
async function loadHouseholdBalances(household) {
  const [snap, settlements] = await Promise.all([
    db().collection("expenses").where("householdId", "==", household.id).get(),
    loadSettlements(household.id),
  ]);
  return runningBalances(household.memberIds, snap.docs.map(doc => doc.data()), settlements);
}

async function getBalances(req, res, next) {
  try {
    return res.json(await loadHouseholdBalances(req.household));
  } catch (err) {
    return next(err);
  }
}

async function getSuggestedPayments(req, res, next) {
  try {
    const balances = await loadHouseholdBalances(req.household);
    const suggestions = suggestedPayments(balances);
    const usernames = await loadUsernames(suggestions.flatMap(row => [row.payerId, row.receiverId]));
    const payments = suggestions.map(row => ({
      ...row,
      payerUsername: usernames.get(row.payerId),
      receiverUsername: usernames.get(row.receiverId),
    }));
    return res.json({ payments });
  } catch (err) {
    return next(err);
  }
}

// Who owes the signed-in user money (BH1, #81). The user comes from the token,
// never from the request, and only expenses this user paid are counted.
async function getOwedToMe(req, res, next) {
  try {
    const snap = await db()
      .collection("expenses")
      .where("householdId", "==", req.household.id)
      .get();
    const settlements = await loadSettlements(req.household.id);
    const { owed, totalCents } = sharesOwedToUser(
      req.user.uid,
      snap.docs.map((doc) => doc.data()),
      settlements
    );

    const owedToMe = await Promise.all(owed.map(async (row) => {
      const userSnap = await db().collection("users").doc(row.userId).get();
      return { userId: row.userId, username: userSnap.data()?.username || row.userId, amountCents: row.amountCents };
    }));

    return res.json({ owedToMe, totalCents });
  } catch (err) {
    return next(err);
  }
}

// Today's date in Toronto time as "YYYY-MM-DD". The server runs on UTC, so without
// the time zone a payment made in the evening would be saved with tomorrow's date.
function torontoToday(now = new Date(Date.now())) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// Read the whole household once so Settle Up and What Do I Owe use the same
// personal debts and payment history. Both routes take the member from the token.
async function loadMemberActivity(householdId, me) {
  const [expenseSnap, settlements] = await Promise.all([
    db().collection("expenses").where("householdId", "==", householdId).get(),
    loadSettlements(householdId),
  ]);
  const expenses = expenseSnap.docs.map(doc => ({ ...doc.data(), id: doc.id }));
  const debts = debtsBetweenMembers(expenses, settlements);
  const myDebts = debts.filter((debt) => debt.fromUserId === me || debt.toUserId === me);
  const myPayments = settlements
    .filter((payment) => payment.payerId === me || payment.receiverId === me)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  const usernames = new Map();
  const ids = new Set([
    ...myDebts.flatMap((debt) => [debt.fromUserId, debt.toUserId]),
    ...myPayments.flatMap((payment) => [payment.payerId, payment.receiverId]),
  ]);
  await Promise.all([...ids].map(async (uid) => {
    const userSnap = await db().collection("users").doc(uid).get();
    usernames.set(uid, userSnap.data()?.username || uid);
  }));

  const owedToMe = myDebts
    .filter((debt) => debt.toUserId === me)
    .map((debt) => ({ userId: debt.fromUserId, username: usernames.get(debt.fromUserId), amountCents: debt.amountCents }));
  const iOwe = myDebts
    .filter((debt) => debt.fromUserId === me)
    .map((debt) => ({ userId: debt.toUserId, username: usernames.get(debt.toUserId), amountCents: debt.amountCents }));

  const payments = myPayments.map(payment => ({
    payerId: payment.payerId,
    payerUsername: usernames.get(payment.payerId),
    receiverId: payment.receiverId,
    receiverUsername: usernames.get(payment.receiverId),
    amountCents: payment.amountCents,
    date: payment.date,
  }));
  return { expenses, settlements, owedToMe, iOwe, payments };
}

async function getAmountsOwed(req, res, next) {
  try {
    const me = req.user.uid;
    const { expenses, settlements, owedToMe, iOwe, payments } = await loadMemberActivity(req.household.id, me);
    const suggestions = suggestedPayments(runningBalances(req.household.memberIds, expenses, settlements));
    return res.json({
      suggestedPayments: suggestions.filter(row => row.payerId === me || row.receiverId === me),
      owedToMe,
      totalOwedToMeCents: owedToMe.reduce((sum, row) => sum + row.amountCents, 0),
      iOwe,
      totalIOweCents: iOwe.reduce((sum, row) => sum + row.amountCents, 0),
      payments,
    });
  } catch (err) {
    return next(err);
  }
}

async function getBalanceSummary(req, res, next) {
  try {
    const me = req.user.uid;
    const { expenses, settlements, owedToMe, iOwe, payments } = await loadMemberActivity(req.household.id, me);
    const balances = runningBalances(req.household.memberIds, expenses, settlements);
    const balance = balances.find(row => row.userId === me);
    const suggestions = suggestedPayments(balances)
      .filter(row => row.payerId === me || row.receiverId === me);
    const myExpenses = [];
    let expensesPaidCents = 0;
    let mySharesCents = 0;

    for (const expense of expenses) {
      const shares = expense.shares.filter(share => shareUserId(share) === me);
      const paidByMe = expense.payerId === me;
      if (!paidByMe && shares.length === 0) continue;

      const myShareCents = shares.reduce((sum, share) => sum + share.amountCents, 0);
      if (paidByMe) expensesPaidCents += expense.amountCents;
      mySharesCents += myShareCents;
      myExpenses.push({
        id: expense.id, date: expense.date, description: expense.description,
        amountCents: expense.amountCents, payerId: expense.payerId, paidByMe, myShareCents,
      });
    }
    myExpenses.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || a.id.localeCompare(b.id));

    const directDebts = [
      ...iOwe.map(row => ({ ...row, direction: "iOwe" })),
      ...owedToMe.map(row => ({ ...row, direction: "owedToMe" })),
    ];
    const breakdown = {
      expensesPaidCents,
      mySharesCents,
      paymentsMadeCents: payments.filter(p => p.payerId === me).reduce((sum, p) => sum + p.amountCents, 0),
      paymentsReceivedCents: payments.filter(p => p.receiverId === me).reduce((sum, p) => sum + p.amountCents, 0),
    };
    return res.json({ netBalanceCents: balance.balanceCents, directDebts, suggestedPayments: suggestions, expenses: myExpenses, payments, breakdown });
  } catch (err) {
    return next(err);
  }
}

// "YYYY-MM", and a real calendar month. 2026-13 is not a month.
const BUDGET_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function budgetFromBody(body, household) {
  const category = typeof body?.category === "string" ? body.category.trim() : "";
  const month = typeof body?.month === "string" ? body.month.trim() : "";
  const limitCents = body?.limitCents;

  validateCategory(category, household);

  if (!BUDGET_MONTH.test(month)) {
    throw httpError(400, "Month must be YYYY-MM");
  }
  if (!Number.isSafeInteger(limitCents) || limitCents < 0) {
    throw httpError(400, "Limit must be a whole number of cents, zero or greater");
  }

  return { householdId: household.id, category, month, limitCents };
}

// One budget per household, category, and month (docs/data-model.md section 7).
// A later save changes that document. It does not add a second one.
async function budgetFor(householdId, category, month) {
  const snap = await db().collection("budgets").where("householdId", "==", householdId).get();
  return snap.docs.find((doc) => {
    const data = doc.data() || {};
    return data.category === category && data.month === month;
  }) || null;
}

// Any member can set or change a budget, including a regular member (HM13, #63).
// The Household Admin is not required. The household comes from the route.
async function saveBudget(req, res, next) {
  try {
    const budget = budgetFromBody(req.body, req.household);
    const existing = await budgetFor(req.household.id, budget.category, budget.month);
    if (existing) {
      await db().collection("budgets").doc(existing.id).update({ limitCents: budget.limitCents });
      return res.json({ id: existing.id, ...budget });
    }

    const ref = db().collection("budgets").doc();
    await ref.set(budget);
    return res.status(201).json({ id: ref.id, ...budget });
  } catch (err) {
    return next(err);
  }
}

// Spent, limit, and what is left for each category in the current Toronto month
// (HM14, #90). The limit is the effective one, so a new month keeps last month's
// limit and starts at $0 spent. Expenses from another month are not counted.
async function getBudgetProgress(req, res, next) {
  try {
    const [expenseSnap, budgetSnap] = await Promise.all([
      db().collection("expenses").where("householdId", "==", req.household.id).get(),
      db().collection("budgets").where("householdId", "==", req.household.id).get(),
    ]);
    const month = torontoMonth();
    return res.json({
      month,
      categories: budgetStatus(
        expenseSnap.docs.map((doc) => doc.data()),
        budgetSnap.docs.map((doc) => doc.data()),
        month,
        categoriesFor(req.household)
      ),
    });
  } catch (err) {
    return next(err);
  }
}

// Budgets saved for this household. ?month=YYYY-MM keeps one month.
async function getBudgets(req, res, next) {
  try {
    const month = typeof req.query.month === "string" ? req.query.month.trim() : "";
    if (month && !BUDGET_MONTH.test(month)) {
      throw httpError(400, "Month must be YYYY-MM");
    }

    const snap = await db()
      .collection("budgets")
      .where("householdId", "==", req.household.id)
      .get();
    const budgets = snap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .filter((budget) => !month || budget.month === month)
      .sort((a, b) => String(a.month).localeCompare(String(b.month))
        || String(a.category).localeCompare(String(b.category)));
    return res.json(budgets);
  } catch (err) {
    return next(err);
  }
}

// Every payment recorded for this household. Read from Firestore on each request
// so a payment just saved by the settlement API shows up at once, including one
// that covers only part of a debt. Newest date first. Usernames say who paid and
// who received. Sorted here, not in the query, for the same reason as expenses:
// filtering and sorting on different fields needs a composite index.
async function getSettlements(req, res, next) {
  try {
    const snap = await db()
      .collection("settlements")
      .where("householdId", "==", req.household.id)
      .get();
    const settlements = snap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

    const usernames = new Map();
    const ids = new Set(settlements.flatMap((payment) => [payment.payerId, payment.receiverId]));
    await Promise.all([...ids].map(async (uid) => {
      const userSnap = await db().collection("users").doc(uid).get();
      usernames.set(uid, userSnap.data()?.username || uid);
    }));

    return res.json(settlements.map((payment) => ({
      id: payment.id,
      householdId: payment.householdId,
      date: payment.date,
      payerId: payment.payerId,
      payerUsername: usernames.get(payment.payerId),
      receiverId: payment.receiverId,
      receiverUsername: usernames.get(payment.receiverId),
      amountCents: payment.amountCents,
    })));
  } catch (err) {
    return next(err);
  }
}

function dollars(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

// Compare both figures the form loaded, even if the larger one stayed the same.
function paymentAmounts(memberIds, expenses, settlements, payerId, receiverId) {
  const direct = debtsBetweenMembers(expenses, settlements)
    .find(row => row.fromUserId === payerId && row.toUserId === receiverId);
  const suggested = suggestedPayments(runningBalances(memberIds, expenses, settlements))
    .find(row => row.payerId === payerId && row.receiverId === receiverId);
  return { directCents: direct?.amountCents || 0, suggestedCents: suggested?.amountCents || 0 };
}

function validatePayment(payment, me, memberIds) {
  const { payerId, receiverId, amountCents, date } = payment;
  if (!memberIds.includes(me)) throw httpError(403, "You are not a member of this household");
  if (!payerId) throw httpError(400, "Payer is required");
  if (!receiverId) throw httpError(400, "Receiver is required");
  if (!memberIds.includes(payerId)) throw httpError(400, "The payer must be a member of this household");
  if (!memberIds.includes(receiverId)) throw httpError(400, "The receiver must be a member of this household");
  if (payerId === receiverId) throw httpError(400, "You cannot pay yourself");
  if (me !== payerId && me !== receiverId) throw httpError(403, "Only the payer or the receiver can record this payment");
  if (!Number.isSafeInteger(amountCents) || amountCents < 1) {
    throw httpError(400, "Amount must be a whole number of cents greater than zero");
  }
  if (!isCalendarDate(date)) throw httpError(400, "Date must be YYYY-MM-DD");
  if (date > torontoToday()) throw httpError(400, "The date cannot be in the future");
}

async function createSettlement(req, res, next) {
  try {
    const me = req.user.uid;
    const householdId = req.household.id;
    const body = req.body || {};
    const { requestId, expectedDirectCents, expectedSuggestedCents } = body;
    if (typeof requestId !== "string" || !requestId.trim() || requestId.length > 128) {
      throw httpError(400, "A payment request ID of up to 128 characters is required");
    }
    if (![expectedDirectCents, expectedSuggestedCents].every(n => Number.isSafeInteger(n) && n >= 0)) {
      throw httpError(400, "The displayed direct and suggested amounts are required in whole cents");
    }
    const payment = {
      householdId,
      payerId: body.payerId === undefined ? me : (typeof body.payerId === "string" ? body.payerId.trim() : ""),
      receiverId: typeof body.receiverId === "string" ? body.receiverId.trim() : "",
      amountCents: body.amountCents,
      date: body.date === undefined ? torontoToday() : (typeof body.date === "string" ? body.date.trim() : ""),
    };
    const store = db();
    const id = crypto.createHash("sha256").update(JSON.stringify([householdId, me, requestId])).digest("hex");
    const ref = store.collection("settlements").doc(id);
    const householdRef = store.collection("households").doc(householdId);
    const result = await store.runTransaction(async tx => {
      const household = await tx.get(householdRef);
      if (!household.exists) throw httpError(404, "Household not found");
      const { memberIds } = household.data();
      validatePayment(payment, me, memberIds);
      const previous = await tx.get(ref);
      if (previous.exists) {
        const saved = previous.data();
        if (saved.payerId !== payment.payerId || saved.receiverId !== payment.receiverId ||
            saved.amountCents !== payment.amountCents || (body.date !== undefined && saved.date !== payment.date)) {
          throw httpError(409, "This request ID has already been used for a different payment");
        }
        return { status: 201, body: { id, ...saved } };
      }

      const expenses = await tx.get(store.collection("expenses").where("householdId", "==", householdId));
      const settlements = await tx.get(store.collection("settlements").where("householdId", "==", householdId));
      const { directCents, suggestedCents } = paymentAmounts(
        memberIds, expenses.docs.map(doc => doc.data()), settlements.docs.map(doc => doc.data()),
        payment.payerId, payment.receiverId
      );
      if (directCents !== expectedDirectCents || suggestedCents !== expectedSuggestedCents) {
        return {
          status: 409,
          body: { code: "STALE_SETTLEMENT", error: "Amounts changed. Refresh Settle Up and review the new amounts before saving." },
        };
      }
      const cap = Math.max(directCents, suggestedCents);
      if (!cap) throw httpError(400, "Nothing is owed from the payer to the receiver, so there is no payment to record");
      if (payment.amountCents > cap) {
        throw httpError(400, `The payment cannot be more than ${dollars(cap)}, the most that is owed or suggested`);
      }
      // Distinct request IDs must also contend on one document, even on the first payment.
      tx.update(householdRef, { lastSettlementId: id });
      tx.set(ref, payment);
      return { status: 201, body: { id, ...payment } };
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    return next(err);
  }
}

// The longest question the assistant takes, in characters.
const MAX_QUESTION_LENGTH = 500;

// Household assistant (HM17, #230). The model only picks one of the allowed
// read-only functions. The household comes from the route and the user from the
// token, never from the question or the body. The question itself is not logged.
async function askAssistant(req, res, next) {
  try {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (!question) {
      return res.status(400).json({ error: "Question is required" });
    }
    if (question.length > MAX_QUESTION_LENGTH) {
      return res.status(400).json({ error: `Question must be ${MAX_QUESTION_LENGTH} characters or fewer` });
    }

    const householdId = req.household.id;
    const answer = await answerQuestion(question, {
      household: req.household,
      userId: req.user.uid,
      categories: categoriesFor(req.household),
      // Read the same way as torontoMonth, so tests can set the date with Date.now
      today: new Date(Date.now()),
      loadActivity: async () => {
        const [snap, settlements] = await Promise.all([
          db().collection("expenses").where("householdId", "==", householdId).get(),
          loadSettlements(householdId),
        ]);
        return { expenses: snap.docs.map((doc) => doc.data()), settlements };
      },
      loadBudgets: async () => {
        const snap = await db().collection("budgets").where("householdId", "==", householdId).get();
        return snap.docs.map((doc) => doc.data());
      },
      loadUsernames,
    });
    return res.json({ answer });
  } catch (err) {
    if (err.assistantUnavailable) {
      // Only the kind of failure, so the question and the key never reach the logs
      console.error("Assistant model call failed:", err.cause?.status || err.cause?.name || "unknown error");
      return res.status(503).json({ error: UNAVAILABLE_ERROR });
    }
    return next(err);
  }
}

router.post("/", createHousehold);
router.post("/join", joinHousehold);
router.get("/current", loadCurrentHousehold, requireHouseholdMember, getCurrentHousehold);
router.get("/:householdId", requireHouseholdMember, getHousehold);
router.get("/:householdId/categories", requireHouseholdMember, getCategories);
router.post("/:householdId/categories", requireHouseholdMember, addCustomCategory);
router.get("/:householdId/members", requireHouseholdMember, getMembers);
router.get("/:householdId/expenses", requireHouseholdMember, getExpenses);
router.post("/:householdId/expenses", requireHouseholdMember, createExpense);
router.get("/:householdId/debts", requireHouseholdMember, getDebts);
router.get("/:householdId/balances", requireHouseholdMember, getBalances);
router.get("/:householdId/suggested-payments", requireHouseholdMember, getSuggestedPayments);
router.get("/:householdId/owed-to-me", requireHouseholdMember, getOwedToMe);
router.get("/:householdId/amounts-owed", requireHouseholdMember, getAmountsOwed);
router.get("/:householdId/balance-summary", requireHouseholdMember, getBalanceSummary);
router.post("/:householdId/settlements", requireHouseholdMember, createSettlement);
router.get("/:householdId/settlements", requireHouseholdMember, getSettlements);
router.get("/:householdId/budgets", requireHouseholdMember, getBudgets);
router.post("/:householdId/budgets", requireHouseholdMember, saveBudget);
router.get("/:householdId/budget-progress", requireHouseholdMember, getBudgetProgress);
router.post("/:householdId/assistant", requireHouseholdMember, askAssistant);

module.exports = router;