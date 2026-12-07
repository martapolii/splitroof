const assistantModel = require("./assistantModel");
const { runningBalances } = require("./balanceService");
const { debtsBetweenMembers } = require("./debtService");
const { sharesOwedToUser } = require("./owedService");
const { householdSpendingCents } = require("./spendingService");
const { categoryBudget, budgetPace, torontoDay } = require("./budgetService");

// HM17 (#230). The assistant can only run the read-only functions listed here.
// Whatever the model picks is checked against this list before anything runs.

const OUT_OF_SCOPE_ANSWER = "Sorry, I can only answer questions about this household's balances, spending and budgets.";
// #232: the fixed answer when someone asks the assistant to add, change or delete something
const CHANGE_REFUSED_ANSWER = "Sorry, I can't add, change or delete anything. "
  + "I can only answer questions about this household's balances, spending and budgets.";
const BAD_MONTH_ANSWER = "Sorry, I couldn't tell which month you meant. "
  + "Ask with a month name like September, or a month like 2026-09.";
const UNAVAILABLE_ERROR = "The assistant is not available right now. Please try again later.";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// "$1,234.56" from 123456 cents. The sign is added by the caller.
function dollars(cents) {
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString("en-US");
  return `$${whole}.${String(abs % 100).padStart(2, "0")}`;
}

function netBalanceAnswer(balanceCents) {
  if (balanceCents < 0) {
    return `Your net balance is -${dollars(balanceCents)}, so you owe ${dollars(balanceCents)} overall.`;
  }
  if (balanceCents > 0) {
    return `Your net balance is ${dollars(balanceCents)}, so the household owes you ${dollars(balanceCents)} overall.`;
  }
  return "Your net balance is $0.00, so you are all settled up.";
}

// "Sam $30.00", "Sam $30.00 and Pat $5.00", "Sam $30.00, Pat $5.00 and Lee $1.00"
function listOf(parts) {
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function myNetBalance(household, userId, expenses, settlements) {
  const mine = runningBalances(household.memberIds, expenses, settlements)
    .find((row) => row.userId === userId);
  return mine ? mine.balanceCents : 0;
}

// "YYYY-MM" for today's month in Toronto, the same month as torontoMonth in the route.
function currentMonth(today) {
  const { year, month } = torontoDay(today);
  return `${year}-${String(month).padStart(2, "0")}`;
}

// "September 2026" from "2026-09"
function monthLabel(month) {
  const [year, number] = month.split("-");
  return `${MONTH_NAMES[Number(number) - 1]} ${year}`;
}

// The month the model passed, as "YYYY-MM", or null when it can't be read.
// Takes "2026-09", "September", "sept" or "September 2026". A month name with no
// year is the latest one that isn't after this month, so "December" asked in
// November 2026 is 2025-12.
function monthFrom(text, today) {
  const value = text.trim().toLowerCase();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;

  const match = /^([a-z]+)\.?(?:,?\s+(\d{4}))?$/.exec(value);
  if (!match) return null;
  const word = match[1];
  const index = MONTH_NAMES.findIndex((name) => name.toLowerCase() === word
    || (word.length >= 3 && name.toLowerCase().startsWith(word)));
  if (index === -1) return null;

  let year = match[2] ? Number(match[2]) : null;
  if (year === null) {
    const now = torontoDay(today);
    year = index + 1 <= now.month ? now.year : now.year - 1;
  }
  return `${year}-${String(index + 1).padStart(2, "0")}`;
}

// The household's own spelling of a category, whatever case the model used.
function categoryFrom(text, categories) {
  const value = text.trim().toLowerCase();
  return categories.find((category) => category.toLowerCase() === value) || null;
}

// The model's text is never put in the answer, so an unknown category gets a fixed
// answer with the household's own list.
function unknownCategoryAnswer(categories) {
  return `Sorry, that isn't one of this household's categories. The categories are ${listOf(categories)}.`;
}

function spendingAnswer(cents, category, month, today) {
  const when = month === currentMonth(today) ? "this month" : `in ${monthLabel(month)}`;
  const what = category ? ` on ${category}` : "";
  return `The household spent ${dollars(cents)}${what} ${when}.`;
}

function budgetAnswer(category, spentCents, limitCents, today) {
  if (limitCents === null) {
    return `There is no budget for ${category} this month. `
      + `The household has spent ${dollars(spentCents)} on ${category} so far.`;
  }
  const spent = `The household has spent ${dollars(spentCents)} of the ${dollars(limitCents)} ${category} budget this month`;
  if (budgetPace(spentCents, limitCents, today).status === "likely-over") {
    return `${spent}. It is spending faster than the budget allows and is likely to go over it this month.`;
  }
  return `${spent}, so it is on track to stay within the budget.`;
}

// args lists every argument a function takes and its type. The input can only have
// these keys, each with its type, and every argument not marked optional must be there.
const FUNCTIONS = new Map([
  ["my_net_balance", {
    description: "Get the signed-in user's net balance in their current household: "
      + "what they owe overall, or what the household owes them. Takes no arguments.",
    args: {},
    // Same data and calculation as GET .../balances
    async run({ household, userId, loadActivity }) {
      const { expenses, settlements } = await loadActivity();
      return netBalanceAnswer(myNetBalance(household, userId, expenses, settlements));
    },
  }],
  // #231: direct debts each way, then the net balance, so the answer says which is which
  ["my_debts", {
    description: "Get what the signed-in user owes each other member directly in their current household, "
      + "and their net balance. Use for questions like \"How much do I owe?\". Takes no arguments.",
    args: {},
    // Same debts as GET .../debts and Settle Up
    async run({ household, userId, loadActivity, loadUsernames }) {
      const { expenses, settlements } = await loadActivity();
      const debts = debtsBetweenMembers(expenses, settlements).filter((debt) => debt.fromUserId === userId);
      const net = netBalanceAnswer(myNetBalance(household, userId, expenses, settlements));
      if (debts.length === 0) return `You don't owe anyone directly. ${net}`;

      const usernames = await loadUsernames(debts.map((debt) => debt.toUserId));
      const parts = debts.map((debt) => `${usernames.get(debt.toUserId)} ${dollars(debt.amountCents)}`);
      return `You owe ${listOf(parts)} directly. ${net}`;
    },
  }],
  ["owed_to_me", {
    description: "Get what each other member owes the signed-in user directly in their current household, "
      + "and their net balance. Use for questions like \"How much am I owed?\". Takes no arguments.",
    args: {},
    // Same numbers as GET .../owed-to-me (Who Owes Me)
    async run({ household, userId, loadActivity, loadUsernames }) {
      const { expenses, settlements } = await loadActivity();
      const { owed } = sharesOwedToUser(userId, expenses, settlements);
      const net = netBalanceAnswer(myNetBalance(household, userId, expenses, settlements));
      if (owed.length === 0) return `Nobody owes you anything directly. ${net}`;

      const usernames = await loadUsernames(owed.map((row) => row.userId));
      const parts = owed.map((row) => `${usernames.get(row.userId)} owes you ${dollars(row.amountCents)}`);
      return `${listOf(parts)} directly. ${net}`;
    },
  }],
  // HM18 (#243): the same totals as the dashboard, from the spending service
  ["household_spending", {
    description: "Get how much the whole household spent, in one category, in one month, or both. "
      + "Use for questions like \"How much did we spend on groceries this month?\" or "
      + "\"How much did we spend in September?\". Leave out month for this month.",
    args: {
      category: {
        type: "string",
        optional: true,
        description: "The spending category as the user said it, for example Groceries. Leave out for all categories.",
      },
      month: {
        type: "string",
        optional: true,
        description: "The month as the user said it: a month name like September, or YYYY-MM. Leave out for this month.",
      },
    },
    async run({ loadActivity, categories, today }, input) {
      let category;
      if (input.category !== undefined) {
        category = categoryFrom(input.category, categories);
        if (!category) return unknownCategoryAnswer(categories);
      }
      const month = input.month === undefined ? currentMonth(today) : monthFrom(input.month, today);
      if (!month) return BAD_MONTH_ANSWER;

      const { expenses } = await loadActivity();
      return spendingAnswer(householdSpendingCents(expenses, month, category), category, month, today);
    },
  }],
  // HM19 (#239, #240): spent, limit and pace for this month, from the budget service
  ["category_budget", {
    description: "Get how the household is doing against its budget for one category this month: "
      + "how much was spent, the budget limit, and whether it is on track or likely to go over. "
      + "Use for questions like \"Are we on track with our groceries budget?\".",
    args: {
      category: {
        type: "string",
        description: "The budget category as the user said it, for example Groceries.",
      },
    },
    async run({ loadActivity, loadBudgets, categories, today }, input) {
      const category = categoryFrom(input.category, categories);
      if (!category) return unknownCategoryAnswer(categories);

      const [{ expenses }, budgets] = await Promise.all([loadActivity(), loadBudgets()]);
      const { spentCents, limitCents } = categoryBudget(expenses, budgets, category, currentMonth(today));
      return budgetAnswer(category, spentCents, limitCents, today);
    },
  }],
  // #232: picking this changes nothing. It only gives the fixed answer.
  ["refuse_change", {
    description: "Call this whenever the user asks you to add, change, edit, delete, record or settle anything, "
      + "like an expense, a payment, a budget or a member, instead of calling no function. "
      + "The assistant can't change anything, so this only tells the user that. Takes no arguments.",
    args: {},
    async run() {
      return CHANGE_REFUSED_ANSWER;
    },
  }],
]);

// What the model is told about each function. No household or user data in here.
const TOOLS = [...FUNCTIONS].map(([name, fn]) => ({
  name,
  description: fn.description,
  input_schema: {
    type: "object",
    properties: Object.fromEntries(Object.entries(fn.args).map(([arg, { type, description }]) =>
      [arg, description ? { type, description } : { type }])),
    required: Object.keys(fn.args).filter((arg) => !fn.args[arg].optional),
  },
}));

function isAllowedCall(call) {
  if (!call || typeof call.name !== "string" || !FUNCTIONS.has(call.name)) return false;
  const input = call.input;
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;

  const args = FUNCTIONS.get(call.name).args;
  const known = Object.keys(input).every((key) => Object.hasOwn(args, key) && typeof input[key] === args[key].type);
  if (!known) return false;
  return Object.keys(args).every((key) => args[key].optional || Object.hasOwn(input, key));
}

function unavailableError(cause) {
  const error = new Error(UNAVAILABLE_ERROR);
  error.status = 503;
  error.assistantUnavailable = true;
  error.cause = cause;
  return error;
}

// context: { household, userId, categories, today, loadActivity, loadBudgets, loadUsernames }
// from the route, never from the question. today is a Date, so tests can set it.
// chooseFunction can be swapped out, but the tests replace assistantModel.js with jest.mock.
async function answerQuestion(question, context, chooseFunction = assistantModel.chooseFunction) {
  let call;
  try {
    call = await chooseFunction(question, TOOLS);
  } catch (err) {
    throw unavailableError(err);
  }

  if (!isAllowedCall(call)) return OUT_OF_SCOPE_ANSWER;
  return FUNCTIONS.get(call.name).run(context, call.input);
}

module.exports = {
  answerQuestion,
  isAllowedCall,
  netBalanceAnswer,
  monthFrom,
  TOOLS,
  OUT_OF_SCOPE_ANSWER,
  CHANGE_REFUSED_ANSWER,
  BAD_MONTH_ANSWER,
  UNAVAILABLE_ERROR,
};
