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

  return debts.sort((a, b) =>
    b.amountCents - a.amountCents ||
    a.fromUserId.localeCompare(b.fromUserId) ||
    a.toUserId.localeCompare(b.toUserId));
}

module.exports = { debtsBetweenMembers };
