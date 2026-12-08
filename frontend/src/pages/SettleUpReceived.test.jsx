import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HouseholdAPI } from "../api.js";
import SettleUp from "./SettleUp.jsx";
import WhoOwesMe from "./WhoOwesMe.jsx";

// #212: a payment someone made to the signed-in user can be recorded too
jest.mock("../api.js", () => ({
  HouseholdAPI: { current: jest.fn(), balanceSummary: jest.fn(), createSettlement: jest.fn(), owedToMe: jest.fn() },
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

beforeEach(() => {
  jest.clearAllMocks();
  HouseholdAPI.current.mockResolvedValue({ household: { id: "houseA", name: "Apartment A" }, user: { uid: "sam" } });
  HouseholdAPI.balanceSummary.mockResolvedValue(summary());
  HouseholdAPI.createSettlement.mockResolvedValue({});
});

function open(path = "/settle") {
  render(<MemoryRouter initialEntries={[path]}><SettleUp /></MemoryRouter>);
}

test("lists people who owe you next to people you owe", async () => {
  open();

  const member = await screen.findByLabelText("Member");
  expect(within(member).getByRole("option", { name: "Alex: you owe $30.00" })).toBeInTheDocument();
  expect(within(member).getByRole("option", { name: "Jo: owes you $50.00" })).toBeInTheDocument();
});

test("opens with the member from Who Owes Me picked and records the payment they made to you", async () => {
  open("/settle?member=jo");

  expect(await screen.findByLabelText("Member")).toHaveValue("jo");
  expect(screen.getByText(/Jo owes you \$50\.00\. Record it here when they pay you\./)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "20.00" } });
  fireEvent.click(screen.getByRole("button", { name: "Record payment" }));

  await screen.findByText("Payment recorded.");
  expect(HouseholdAPI.createSettlement.mock.calls[0][1]).toMatchObject({
    payerId: "jo", receiverId: "sam", amountCents: 2000,
    expectedDirectCents: 5000, expectedSuggestedCents: 6000,
  });
});

test("paying someone you owe still records you as the payer", async () => {
  open("/settle?member=alex");
  await screen.findByLabelText("Member");
  fireEvent.click(screen.getByRole("button", { name: "Pay the whole balance" }));

  await screen.findByText("Payment recorded.");
  const body = HouseholdAPI.createSettlement.mock.calls[0][1];
  expect(body).toMatchObject({ receiverId: "alex", amountCents: 3000, expectedDirectCents: 3000, expectedSuggestedCents: 3000 });
  expect(body).not.toHaveProperty("payerId");
});

test("asks to confirm a payment you already recorded as received", async () => {
  HouseholdAPI.balanceSummary.mockResolvedValue(
    summary([{ payerId: "jo", receiverId: "sam", amountCents: 2000, date: "2026-12-08" }]),
  );
  open("/settle?member=jo");
  await screen.findByLabelText("Member");
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-08" } });
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "20.00" } });
  fireEvent.click(screen.getByRole("button", { name: "Record payment" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("A payment from Jo to you for $20.00 on 2026-12-08 is already recorded.");
  expect(HouseholdAPI.createSettlement).not.toHaveBeenCalled();
});

test("Who Owes Me links each member to Settle Up with that member picked", async () => {
  HouseholdAPI.owedToMe.mockResolvedValue({
    owedToMe: [{ userId: "jo", username: "Jo", amountCents: 5000 }],
    totalCents: 5000,
  });
  render(<WhoOwesMe />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("link", { name: "Settle Up with Jo" })).toHaveAttribute("href", "/settle?member=jo");
});
