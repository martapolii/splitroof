import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HouseholdAPI } from "../api.js";
import SettleUp from "./SettleUp.jsx";

// #212: which member Settle Up picks and the texts for a received payment
jest.mock("../api.js", () => ({
  HouseholdAPI: { current: jest.fn(), balanceSummary: jest.fn(), createSettlement: jest.fn() },
}));
jest.mock("aos", () => ({ init: jest.fn() }));
jest.mock("../components/Hero.jsx", () => () => null);

// Sam (the signed-in user) owes Alex $30 and Jo owes Sam $50.
const summary = (payments = []) => ({
  directDebts: [
    { userId: "alex", username: "Alex", amountCents: 3000, direction: "iOwe" },
    { userId: "jo", username: "Jo", amountCents: 5000, direction: "owedToMe" },
  ],
  suggestedPayments: [
    { payerId: "sam", receiverId: "alex", amountCents: 3000 },
    { payerId: "jo", receiverId: "sam", amountCents: 6000 },
  ],
  netBalanceCents: 2000,
  payments,
});

// Sam owes Zed $15 and Bob owes Sam $40. Bob comes first by name.
const zedAndBob = () => ({
  directDebts: [
    { userId: "bob", username: "Bob", amountCents: 4000, direction: "owedToMe" },
    { userId: "zed", username: "Zed", amountCents: 1500, direction: "iOwe" },
  ],
  suggestedPayments: [
    { payerId: "sam", receiverId: "zed", amountCents: 1500 },
    { payerId: "bob", receiverId: "sam", amountCents: 4000 },
  ],
  netBalanceCents: 2500,
  payments: [],
});

beforeEach(() => {
  jest.clearAllMocks();
  HouseholdAPI.current.mockResolvedValue({ household: { id: "houseA", name: "Apartment A" }, user: { uid: "sam" } });
  HouseholdAPI.balanceSummary.mockResolvedValue(summary());
  HouseholdAPI.createSettlement.mockResolvedValue({});
});

function open(path = "/settle") {
  render(<MemoryRouter initialEntries={[path]}><SettleUp /></MemoryRouter>);
}

// #212: with no member in the link, someone you owe is picked first
test("bare /settle picks someone you owe before someone who owes you", async () => {
  HouseholdAPI.balanceSummary.mockResolvedValue(zedAndBob());
  open();

  expect(await screen.findByLabelText("Member")).toHaveValue("zed");
  fireEvent.click(screen.getByRole("button", { name: "Pay the whole balance" }));

  await screen.findByText("Payment recorded.");
  const body = HouseholdAPI.createSettlement.mock.calls[0][1];
  expect(body).toMatchObject({ receiverId: "zed", amountCents: 1500 });
  expect(body).not.toHaveProperty("payerId");
});

// #212: a link still picks the member it names, whichever way the debt goes
test("a link to someone who owes you still picks them", async () => {
  HouseholdAPI.balanceSummary.mockResolvedValue(zedAndBob());
  open("/settle?member=bob");

  expect(await screen.findByLabelText("Member")).toHaveValue("bob");
  expect(screen.queryByText(/nothing left to settle/)).not.toBeInTheDocument();
});

// #212: a link to a member who already settled says so
test("a link to a member with nothing left to settle shows a note", async () => {
  HouseholdAPI.balanceSummary.mockResolvedValue({
    ...summary(),
    directDebts: [{ userId: "alex", username: "Alex", amountCents: 3000, direction: "iOwe" }],
  });
  open("/settle?member=jo");

  expect(await screen.findByLabelText("Member")).toHaveValue("alex");
  expect(screen.getByText(/The member in the link has nothing left to settle/)).toBeInTheDocument();
});

// #212: the confirm button for a received duplicate says Record
test("the confirm button for a payment you received says Record", async () => {
  HouseholdAPI.balanceSummary.mockResolvedValue(
    summary([{ payerId: "jo", receiverId: "sam", amountCents: 2000, date: "2026-12-08" }]),
  );
  open("/settle?member=jo");
  await screen.findByLabelText("Member");
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-08" } });
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "20.00" } });
  fireEvent.click(screen.getByRole("button", { name: "Record payment" }));

  const confirm = await screen.findByRole("alert");
  expect(within(confirm).getByRole("button", { name: "Record" })).toBeInTheDocument();
  expect(within(confirm).queryByRole("button", { name: "Pay" })).not.toBeInTheDocument();
});

// #212: a received payment larger than the debt flips it, and the result says You owe
test("the result says You owe when a received payment flips the debt", async () => {
  HouseholdAPI.balanceSummary
    .mockResolvedValueOnce(summary())
    .mockResolvedValueOnce({
      ...summary(),
      directDebts: [
        { userId: "alex", username: "Alex", amountCents: 3000, direction: "iOwe" },
        { userId: "jo", username: "Jo", amountCents: 1000, direction: "iOwe" },
      ],
    });
  open("/settle?member=jo");
  await screen.findByLabelText("Member");
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "60.00" } });
  fireEvent.click(screen.getByRole("button", { name: "Record payment" }));

  expect(await screen.findByRole("status")).toHaveTextContent("You owe Jo $10.00");
});
