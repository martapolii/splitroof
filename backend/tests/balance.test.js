const { runningBalances } = require("../src/services/balanceService");

const tenDollars = {
  payerId: "A",
  amountCents: 1000,
  shares: [
    { userId: "A", amountCents: 334 },
    { userId: "B", amountCents: 333 },
    { userId: "C", amountCents: 333 },
  ],
};

describe("HM7 running balances from saved shares", () => {
  it("gives A +$6.66, B -$3.33 and C -$3.33 when A pays $10 for A, B and C", () => {
    expect(runningBalances(["A", "B", "C"], [tenDollars])).toEqual([
      { userId: "A", balanceCents: 666 },
      { userId: "B", balanceCents: -333 },
      { userId: "C", balanceCents: -333 },
    ]);
  });

  it("leaves a member who is not in the expense and did not pay it unchanged", () => {
    expect(runningBalances(["A", "B", "C", "D"], [tenDollars])).toEqual([
      { userId: "A", balanceCents: 666 },
      { userId: "B", balanceCents: -333 },
      { userId: "C", balanceCents: -333 },
      { userId: "D", balanceCents: 0 },
    ]);
  });

  it("credits the payer when they are not one of the shares", () => {
    const expense = {
      payerId: "A",
      amountCents: 1000,
      shares: [
        { userId: "B", amountCents: 334 },
        { userId: "C", amountCents: 333 },
        { userId: "D", amountCents: 333 },
      ],
    };

    expect(runningBalances(["A", "B", "C", "D"], [expense])).toEqual([
      { userId: "A", balanceCents: 1000 },
      { userId: "B", balanceCents: -334 },
      { userId: "C", balanceCents: -333 },
      { userId: "D", balanceCents: -333 },
    ]);
  });

  it("adds later expenses onto the same balances", () => {
    const dinner = {
      payerId: "B",
      amountCents: 900,
      shares: [
        { userId: "A", amountCents: 300 },
        { userId: "B", amountCents: 300 },
        { userId: "C", amountCents: 300 },
      ],
    };

    const balances = runningBalances(["A", "B", "C"], [tenDollars, dinner]);

    expect(balances).toEqual([
      { userId: "A", balanceCents: 366 },
      { userId: "B", balanceCents: 267 },
      { userId: "C", balanceCents: -633 },
    ]);
    expect(balances.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
  });

  it("reads a share saved with memberId and still sums to zero", () => {
    const balances = runningBalances(["A", "B"], [
      {
        payerId: "A",
        amountCents: 500,
        shares: [
          { memberId: "A", amountCents: 250 },
          { memberId: "B", amountCents: 250 },
        ],
      },
    ]);

    expect(balances).toEqual([
      { userId: "A", balanceCents: 250 },
      { userId: "B", balanceCents: -250 },
    ]);
  });

  it("includes someone who left so the balances still add up to zero", () => {
    const balances = runningBalances(["A", "B"], [
      {
        payerId: "A",
        amountCents: 900,
        shares: [
          { userId: "A", amountCents: 300 },
          { userId: "B", amountCents: 300 },
          { userId: "C", amountCents: 300 },
        ],
      },
    ]);

    expect(balances).toEqual([
      { userId: "A", balanceCents: 600 },
      { userId: "B", balanceCents: -300 },
      { userId: "C", balanceCents: -300 },
    ]);
    expect(balances.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
  });

  it("starts everyone at zero when there are no expenses", () => {
    expect(runningBalances(["A", "B"], [])).toEqual([
      { userId: "A", balanceCents: 0 },
      { userId: "B", balanceCents: 0 },
    ]);
  });

  it.each([
    [null, []],
    [["A", ""], []],
    [["A"], null],
    [["A"], [{ payerId: "A", amountCents: 10.5, shares: [] }]],
    [["A"], [{ payerId: "A", amountCents: 100, shares: [{ userId: "A" }] }]],
    [["A"], [{ amountCents: 100, shares: [{ userId: "A", amountCents: 100 }] }]],
  ])("rejects invalid balance input (%j, %j)", (members, expenses) => {
    expect(() => runningBalances(members, expenses))
      .toThrow(expect.objectContaining({ status: 400 }));
  });
});

// BH2 (#205): a recorded payment counts in the running balances.
// Rule: the payer's balance goes UP by the amount, the receiver's goes DOWN,
// so all the balances still add up to $0. Amounts are in cents ($20 = 2000).
describe("BH2 payments in running balances (#205)", () => {
  // Starting point for most tests: A pays $90 for A, B and C (a $30 share each).
  // That makes A +$60, B -$30, C -$30 before any payment.
  const ninetyDollars = {
    payerId: "A",
    amountCents: 9000,
    shares: [
      { userId: "A", amountCents: 3000 },
      { userId: "B", amountCents: 3000 },
      { userId: "C", amountCents: 3000 },
    ],
  };

  // Small helper so each test reads like a sentence: payment("B", "A", 2000) = B pays A $20.
  function payment(payerId, receiverId, amountCents) {
    return { payerId, receiverId, amountCents };
  }

  // The example from the task (and HA6 test 2 in #59).
  it("gives A +$40, B -$10 and C -$30 after B pays A $20", () => {
    const balances = runningBalances(["A", "B", "C"], [ninetyDollars], [payment("B", "A", 2000)]);

    expect(balances).toEqual([
      { userId: "A", balanceCents: 4000 },
      { userId: "B", balanceCents: -1000 },
      { userId: "C", balanceCents: -3000 },
    ]);
    // Money only moves between people, so the total must stay $0.
    expect(balances.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
  });

  // B owed $30, so paying $30 clears B. A is still owed by C only ($30).
  it("brings the payer and receiver back to zero when B pays all $30", () => {
    expect(runningBalances(["A", "B", "C"], [ninetyDollars], [payment("B", "A", 3000)])).toEqual([
      { userId: "A", balanceCents: 3000 },
      { userId: "B", balanceCents: 0 },
      { userId: "C", balanceCents: -3000 },
    ]);
  });

  // B pays $10 + $5, C pays $30. C is cleared, and B has paid back $15 of $30.
  it("adds up several payments and still sums to zero", () => {
    const balances = runningBalances(
      ["A", "B", "C"],
      [ninetyDollars],
      [payment("B", "A", 1000), payment("C", "A", 3000), payment("B", "A", 500)]
    );

    expect(balances).toEqual([
      { userId: "A", balanceCents: 1500 },
      { userId: "B", balanceCents: -1500 },
      { userId: "C", balanceCents: 0 },
    ]);
    expect(balances.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
  });

  // Someone who left the household (C) can still appear in old payments.
  // They get their own row so the balances still add up to $0.
  it("includes a payer or receiver who is not a member any more", () => {
    const balances = runningBalances(["A", "B"], [ninetyDollars], [payment("C", "A", 1000)]);

    expect(balances).toEqual([
      { userId: "A", balanceCents: 5000 },
      { userId: "B", balanceCents: -3000 },
      { userId: "C", balanceCents: -2000 },
    ]);
    expect(balances.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
  });

  // Safety check: with no payments (or the third input left out) nothing changes,
  // so the existing balance, dashboard and household tests keep their amounts.
  it("gives the same balances as before when there are no payments", () => {
    expect(runningBalances(["A", "B", "C"], [ninetyDollars], [])).toEqual(
      runningBalances(["A", "B", "C"], [ninetyDollars])
    );
  });

  // A bad payment is rejected with a 400, the same way a bad expense already is.
  // Each row is [what is wrong, the bad settlements input].
  it.each([
    ["not a list", "nope"],
    ["not an object", [null]],
    ["zero amount", [{ payerId: "B", receiverId: "A", amountCents: 0 }]],
    ["negative amount", [{ payerId: "B", receiverId: "A", amountCents: -100 }]],
    ["part of a cent", [{ payerId: "B", receiverId: "A", amountCents: 10.5 }]],
    ["no payer", [{ receiverId: "A", amountCents: 100 }]],
    ["no receiver", [{ payerId: "B", amountCents: 100 }]],
    ["payer and receiver the same", [{ payerId: "B", receiverId: "B", amountCents: 100 }]],
  ])("rejects a payment that is %s", (_name, settlements) => {
    expect(() => runningBalances(["A", "B"], [], settlements))
      .toThrow(expect.objectContaining({ status: 400 }));
  });
});