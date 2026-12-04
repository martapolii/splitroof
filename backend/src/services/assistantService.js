const assistantModel = require("./assistantModel");
const { runningBalances } = require("./balanceService");
const { debtsBetweenMembers } = require("./debtService");
const { sharesOwedToUser } = require("./owedService");

// HM17 (#230). The assistant can only run the read-only functions listed here.
// Whatever the model picks is checked against this list before anything runs.

const OUT_OF_SCOPE_ANSWER = "Sorry, I can only answer questions about this household's balances.";
const UNAVAILABLE_ERROR = "The assistant is not available right now. Please try again later.";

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

// args lists every argument a function takes and its type. The input must have
// exactly these keys, so an extra key is refused too.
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
]);

// What the model is told about each function. No household or user data in here.
const TOOLS = [...FUNCTIONS].map(([name, fn]) => ({
  name,
  description: fn.description,
  input_schema: {
    type: "object",
    properties: Object.fromEntries(Object.entries(fn.args).map(([arg, type]) => [arg, { type }])),
    required: Object.keys(fn.args),
  },
}));

function isAllowedCall(call) {
  if (!call || typeof call.name !== "string" || !FUNCTIONS.has(call.name)) return false;
  const input = call.input;
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;

  const args = FUNCTIONS.get(call.name).args;
  const keys = Object.keys(input);
  if (keys.length !== Object.keys(args).length) return false;
  return keys.every((key) => Object.hasOwn(args, key) && typeof input[key] === args[key]);
}

function unavailableError(cause) {
  const error = new Error(UNAVAILABLE_ERROR);
  error.status = 503;
  error.assistantUnavailable = true;
  error.cause = cause;
  return error;
}

// context: { household, userId, loadActivity, loadUsernames } from the route, never from the question.
// chooseFunction can be swapped out, but the tests replace assistantModel.js with jest.mock.
async function answerQuestion(question, context, chooseFunction = assistantModel.chooseFunction) {
  let call;
  try {
    call = await chooseFunction(question, TOOLS);
  } catch (err) {
    throw unavailableError(err);
  }

  if (!isAllowedCall(call)) return OUT_OF_SCOPE_ANSWER;
  return FUNCTIONS.get(call.name).run(context);
}

module.exports = {
  answerQuestion,
  isAllowedCall,
  netBalanceAnswer,
  TOOLS,
  OUT_OF_SCOPE_ANSWER,
  UNAVAILABLE_ERROR,
};
