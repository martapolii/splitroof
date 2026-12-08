const { runningBalances } = require("../src/services/balanceService");
const { suggestedPayments } = require("../src/services/suggestedService");

const ids = ["A", "B", "C"];

function equalExpense(payerId, amountCents) {
  return {
    payerId,
    amountCents,
    shares: ids.map(userId => ({ userId, amountCents: amountCents / ids.length })),
  };
}

function payment(payerId, receiverId, amountCents) {
  return { payerId, receiverId, amountCents };
}

describe("OC2 suggested payments", () => {
  it("suggests B and C each pay A $30, then removes B's recorded payment", () => {
    const expenses = [equalExpense("A", 9000)];
    const first = payment("B", "A", 3000);
    const second = payment("C", "A", 3000);
    expect(suggestedPayments(runningBalances(ids, expenses))).toEqual([first, second]);
    expect(suggestedPayments(runningBalances(ids, expenses, [first]))).toEqual([second]);
  });

  it("returns an empty list when everyone is settled", () => {
    expect(suggestedPayments(runningBalances(ids, []))).toEqual([]);
    expect(suggestedPayments([])).toEqual([]);
  });

  it("suggests only C pays A $30 after A pays $60 and B pays $30", () => {
    const balances = runningBalances(ids, [equalExpense("A", 6000), equalExpense("B", 3000)]);
    expect(suggestedPayments(balances)).toEqual([payment("C", "A", 3000)]);
  });

  it("uses three payments for +40, +30, -30, -20, -20 regardless of input order", () => {
    const balances = [
      { userId: "A", balanceCents: 4000 }, { userId: "B", balanceCents: 3000 },
      { userId: "C", balanceCents: -3000 }, { userId: "D", balanceCents: -2000 },
      { userId: "E", balanceCents: -2000 },
    ];
    const expected = [payment("D", "A", 2000), payment("E", "A", 2000), payment("C", "B", 3000)];
    expect(suggestedPayments(balances)).toEqual(expected);
    expect(suggestedPayments([...balances].reverse())).toEqual(expected);
  });

  it("pays the largest remaining amounts first within a group", () => {
    const balances = [
      { userId: "A", balanceCents: 1100 }, { userId: "B", balanceCents: 700 },
      { userId: "C", balanceCents: -800 }, { userId: "D", balanceCents: -600 },
      { userId: "E", balanceCents: -400 },
    ];
    expect(suggestedPayments(balances)).toEqual([
      payment("C", "A", 800), payment("D", "B", 600),
      payment("E", "A", 300), payment("E", "B", 100),
    ]);
  });

  it("requires whole cents and a zero total", () => {
    expect(() => suggestedPayments([{ userId: "A", balanceCents: 1 }])).toThrow(/zero/);
    expect(() => suggestedPayments([{ userId: "A", balanceCents: 0.1 }])).toThrow(/cents/);
  });
});
