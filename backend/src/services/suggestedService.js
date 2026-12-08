function byUserId(left, right) {
  if (left.userId < right.userId) return -1;
  if (left.userId > right.userId) return 1;
  return 0;
}

function totalCents(group) {
  // Even if each balance is a safe integer, their intermediate sum can be larger.
  return group.reduce((sum, member) => sum + BigInt(member.balanceCents), 0n);
}

// A zero-sum group of k members can settle in at most k - 1 payments.
// Maximizing the number of independent groups therefore minimizes payments.
function mostSettledGroups(members) {
  const groups = [];
  let best = [];

  function placeMember(index) {
    if (index === members.length) {
      if (groups.length > best.length && groups.every(group => totalCents(group) === 0n)) {
        best = groups.map(group => group.slice());
      }
      return;
    }

    const member = members[index];
    for (const group of groups) {
      group.push(member);
      placeMember(index + 1);
      group.pop();
    }
    groups.push([member]);
    placeMember(index + 1);
    groups.pop();
  }

  placeMember(0);
  return best;
}

function settleGroup(group) {
  const payers = [];
  const receivers = [];
  for (const { userId, balanceCents } of group) {
    const member = { userId, remaining: Math.abs(balanceCents) };
    if (balanceCents < 0) payers.push(member);
    else receivers.push(member);
  }

  function largestFirst(left, right) {
    return right.remaining - left.remaining || byUserId(left, right);
  }

  const payments = [];
  while (payers.length > 0) {
    payers.sort(largestFirst);
    receivers.sort(largestFirst);
    const payer = payers[0];
    const receiver = receivers[0];
    const amountCents = Math.min(payer.remaining, receiver.remaining);
    payments.push({ payerId: payer.userId, receiverId: receiver.userId, amountCents });
    payer.remaining -= amountCents;
    receiver.remaining -= amountCents;
    if (payer.remaining === 0) payers.shift();
    if (receiver.remaining === 0) receivers.shift();
  }
  return payments;
}

// Accepts the rows returned by runningBalances. Each suggestion is in integer cents.
function suggestedPayments(balances) {
  if (!balances.every(member => Number.isSafeInteger(member.balanceCents))) {
    throw new Error("Every balance must be a safe integer in cents");
  }
  if (totalCents(balances) !== 0n) {
    throw new Error("Balances must add up to zero");
  }
  const members = balances.filter(member => member.balanceCents !== 0).sort(byUserId);
  return mostSettledGroups(members).flatMap(settleGroup);
}

module.exports = { suggestedPayments };
