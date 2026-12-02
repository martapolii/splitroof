const assistantModel = require("./assistantModel");
const { runningBalances } = require("./balanceService");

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
      const mine = runningBalances(household.memberIds, expenses, settlements)
        .find((row) => row.userId === userId);
      return netBalanceAnswer(mine ? mine.balanceCents : 0);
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

// context: { household, userId, loadActivity } from the route, never from the question.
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
