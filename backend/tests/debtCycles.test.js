const { debtsBetweenMembers } = require("../src/services/debtService");
const { sharesOwedToUser } = require("../src/services/owedService");

function expense(debtor, payer, cents) {
  return { payerId: payer, amountCents: cents, shares: [{ userId: debtor, amountCents: cents }] };
}

function debt(fromUserId, toUserId, amountCents) {
  return { fromUserId, toUserId, amountCents };
}

describe("OC2 debt cycle cancellation", () => {
  it("clears a $10 A-B-C-A loop for both household and owed-to-me reads", () => {
    const expenses = [expense("A", "B", 1000), expense("B", "C", 1000), expense("C", "A", 1000)];
    expect(debtsBetweenMembers(expenses)).toEqual([]);
    expect(sharesOwedToUser("A", expenses)).toEqual({ owed: [], totalCents: 0 });
  });

  it("subtracts only the smallest edge and counts recorded payments before looking for cycles", () => {
    const expenses = [expense("A", "B", 3000), expense("B", "C", 2000), expense("C", "A", 1000)];
    const payment = { payerId: "C", receiverId: "A", amountCents: 1000 };
    const before = [debt("A", "B", 2000), debt("B", "C", 1000)];
    expect(debtsBetweenMembers(expenses)).toEqual(before);
    expect(debtsBetweenMembers(expenses, [payment])).toEqual([debt("A", "B", 3000), debt("B", "C", 2000)]);
    expect(debtsBetweenMembers(expenses)).toEqual(before);
  });

  it("takes overlapping cycles in user ID order when expense and payment records are reversed", () => {
    const expenses = [
      expense("A", "B", 1000), expense("B", "D", 1200), expense("D", "A", 1000),
      expense("B", "C", 1100), expense("C", "A", 1000),
    ];
    const payments = [
      { payerId: "B", receiverId: "D", amountCents: 200 },
      { payerId: "B", receiverId: "C", amountCents: 100 },
    ];
    const expected = [debt("B", "D", 1000), debt("D", "A", 1000)];
    expect(debtsBetweenMembers(expenses, payments)).toEqual(expected);
    expect(debtsBetweenMembers([...expenses].reverse(), [...payments].reverse())).toEqual(expected);
  });

  it("continues until both loops through a shared edge are gone", () => {
    const expenses = [
      expense("A", "B", 2000), expense("B", "C", 1000), expense("C", "A", 1000),
      expense("B", "D", 1000), expense("D", "A", 1000),
    ];
    expect(debtsBetweenMembers(expenses)).toEqual([]);
  });
});
