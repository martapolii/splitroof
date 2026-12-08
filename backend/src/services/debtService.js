function findCycle(outgoing, members) {
  const finished = new Set();
  const path = [];

  function visit(userId) {
    const start = path.findIndex(debt => debt.fromUserId === userId);
    if (start !== -1) return path.slice(start);
    if (finished.has(userId)) return null;

    for (const target of members) {
      const debt = outgoing.get(userId)?.get(target);
      if (!debt || debt.amountCents === 0) continue;
      path.push(debt);
      const cycle = visit(target);
      if (cycle) return cycle;
      path.pop();
    }
    finished.add(userId);
    return null;
  }

  for (const member of members) {
    const cycle = visit(member);
    if (cycle) return cycle;
  }
  return null;
}

// Subtracting the same amount all around a loop preserves each member's balance.
// Each pass removes at least one edge. The maps refer only to this read's debts.
function cancelCycles(debts) {
  const outgoing = new Map();
  const users = new Set();
  for (const debt of debts) {
    users.add(debt.fromUserId);
    users.add(debt.toUserId);
    if (!outgoing.has(debt.fromUserId)) outgoing.set(debt.fromUserId, new Map());
    outgoing.get(debt.fromUserId).set(debt.toUserId, debt);
  }

  const members = [...users].sort();
  let cycle = findCycle(outgoing, members);
  while (cycle) {
    const smallest = Math.min(...cycle.map(debt => debt.amountCents));
    for (const debt of cycle) debt.amountCents -= smallest;
    cycle = findCycle(outgoing, members);
  }
  return debts.filter(debt => debt.amountCents > 0);
}

// BH/HA6 (#78): who owes whom, straight from the saved shares.
// For every expense, each person with a share (other than the payer) owes the payer
// that share. Debts between the same two people are netted into one amount, and
// the result lists only the person who still owes. These are the real debts, not
// suggested payments (that is OC2 in Iteration 2). Money stays in integer cents.
// BH2 (#206): recorded payments (settlements) are counted here too. A payment
// lowers only the debt between its payer and its receiver. A payment bigger than
// that debt turns it around. This runs before any cycle step (#220), so that step
// works on the debts after payments. The balance service has its own payments (#205).
function debtsBetweenMembers(expenses, settlements = []) {
  // Key: the two ids in sorted order. Value: cents the first id owes the second id
  // (negative means the second owes the first).
  const pairs = new Map();

  function addToPair(first, second, cents) {
    const key = `${first}\u0000${second}`;
    const entry = pairs.get(key) || { first, second, cents: 0 };
    entry.cents += cents;
    pairs.set(key, entry);
  }

  for (const expense of expenses) {
    if (!expense || typeof expense.payerId !== "string" || !Array.isArray(expense.shares)) continue;

    for (const share of expense.shares) {
      const debtor = share && (share.userId || share.memberId);
      if (typeof debtor !== "string" || !debtor || debtor === expense.payerId) continue;
      if (!Number.isSafeInteger(share.amountCents) || share.amountCents <= 0) continue;

      const first = debtor < expense.payerId ? debtor : expense.payerId;
      const second = debtor < expense.payerId ? expense.payerId : debtor;
      addToPair(first, second, debtor === first ? share.amountCents : -share.amountCents);
    }
  }

  // A payment from payer to receiver lowers what the payer owes the receiver.
  for (const settlement of settlements) {
    const payer = settlement && settlement.payerId;
    const receiver = settlement && settlement.receiverId;
    if (typeof payer !== "string" || typeof receiver !== "string" || !payer || !receiver || payer === receiver) continue;
    if (!Number.isSafeInteger(settlement.amountCents) || settlement.amountCents <= 0) continue;

    const first = payer < receiver ? payer : receiver;
    const second = payer < receiver ? receiver : payer;
    addToPair(first, second, payer === first ? -settlement.amountCents : settlement.amountCents);
  }

  const debts = [];
  for (const { first, second, cents } of pairs.values()) {
    if (cents > 0) debts.push({ fromUserId: first, toUserId: second, amountCents: cents });
    if (cents < 0) debts.push({ fromUserId: second, toUserId: first, amountCents: -cents });
  }

  return cancelCycles(debts).sort((a, b) =>
    b.amountCents - a.amountCents ||
    a.fromUserId.localeCompare(b.fromUserId) ||
    a.toUserId.localeCompare(b.toUserId));
}

module.exports = { debtsBetweenMembers };
