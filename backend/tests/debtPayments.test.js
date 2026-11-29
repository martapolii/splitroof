const { debtsBetweenMembers } = require("../src/services/debtService");

// sam owes alex $50: alex paid $100 and split it with sam.
const fiftyOwed = [{
  payerId: "alex",
  amountCents: 10000,
  shares: [
    { userId: "alex", amountCents: 5000 },
    { userId: "sam", amountCents: 5000 },
  ],
}];

function payment(payerId, receiverId, amountCents) {
  return { payerId, receiverId, amountCents };
}

describe("debtsBetweenMembers with payments (BH2, #206)", () => {
  it("owes $50 and pays $20 leaves $30, then paying the other $30 leaves $0", () => {
    const afterFirst = debtsBetweenMembers(fiftyOwed, [payment("sam", "alex", 2000)]);
    expect(afterFirst).toEqual([{ fromUserId: "sam", toUserId: "alex", amountCents: 3000 }]);

    const afterSecond = debtsBetweenMembers(fiftyOwed, [
      payment("sam", "alex", 2000),
      payment("sam", "alex", 3000),
    ]);
    expect(afterSecond).toEqual([]);
  });

  it("turns the debt around when a payment is bigger than the debt", () => {
    expect(debtsBetweenMembers(fiftyOwed, [payment("sam", "alex", 7000)])).toEqual([
      { fromUserId: "alex", toUserId: "sam", amountCents: 2000 },
    ]);
  });

  it("only lowers the debt between the payer and the receiver", () => {
    const expenses = [{
      payerId: "alex",
      amountCents: 9000,
      shares: [
        { userId: "alex", amountCents: 3000 },
        { userId: "sam", amountCents: 3000 },
        { userId: "pat", amountCents: 3000 },
      ],
    }];

    expect(debtsBetweenMembers(expenses, [payment("sam", "alex", 1000)])).toEqual([
      { fromUserId: "pat", toUserId: "alex", amountCents: 3000 },
      { fromUserId: "sam", toUserId: "alex", amountCents: 2000 },
    ]);
  });

  it("a payment the other way round adds to the debt instead", () => {
    expect(debtsBetweenMembers(fiftyOwed, [payment("alex", "sam", 1000)])).toEqual([
      { fromUserId: "sam", toUserId: "alex", amountCents: 6000 },
    ]);
  });

  it("ignores payments that are not valid", () => {
    const bad = [
      payment("sam", "sam", 1000),
      payment("sam", "alex", 0),
      payment("sam", "alex", -500),
      payment("sam", "alex", 10.5),
      { receiverId: "alex", amountCents: 1000 },
      null,
    ];

    expect(debtsBetweenMembers(fiftyOwed, bad)).toEqual(debtsBetweenMembers(fiftyOwed));
  });

  it("gives the same amounts as before when there are no payments", () => {
    expect(debtsBetweenMembers(fiftyOwed, [])).toEqual([
      { fromUserId: "sam", toUserId: "alex", amountCents: 5000 },
    ]);
    expect(debtsBetweenMembers(fiftyOwed)).toEqual(debtsBetweenMembers(fiftyOwed, []));
  });
});
