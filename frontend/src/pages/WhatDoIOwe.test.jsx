import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import WhatDoIOwe from "./WhatDoIOwe";
import { HouseholdAPI, apiFetch } from "../api.js";

// No real API in tests
jest.mock("../api.js", () => ({ HouseholdAPI: { current: jest.fn() }, apiFetch: jest.fn() }));
jest.mock("aos", () => ({ init: jest.fn() }));

const current = { user: { uid: "sam", username: "Sam" }, household: { id: "houseA", name: "Apartment A" } };

// same shape as GET /balance-summary (#216), the parts add up to -$45.00: 6000 - 11500 + 2000 - 1000
const summary = {
  netBalanceCents: -4500,
  directDebts: [
    { userId: "u2", username: "Sean", direction: "iOwe", amountCents: 3000 },
    { userId: "u3", username: "Brianna", direction: "iOwe", amountCents: 1500 },
  ],
  expenses: [],
  payments: [],
  breakdown: { expensesPaidCents: 6000, mySharesCents: 11500, paymentsMadeCents: 2000, paymentsReceivedCents: 1000 },
};

beforeEach(() => {
  jest.clearAllMocks();
});

// OC1 test 1 (#215): the parts of the balance add up to the -$45.00 at the top
test("shows net balance and balance breakdown parts that add up to -$45.00", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockResolvedValue(summary);
  render(<WhatDoIOwe />, { wrapper: MemoryRouter });

  const netSection = await screen.findByRole("region", { name: "Net balance" });
  expect(within(netSection).getByText("You owe $45.00")).toBeInTheDocument();

  const breakdownSection = screen.getByRole("region", { name: "How the balance was worked out" });
  expect(within(breakdownSection).getByText("What I paid")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("+$60.00")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("My shares")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("-$115.00")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("Payments I made")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("+$20.00")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("Payments I received")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("-$10.00")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("Net balance total")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("You owe $45.00")).toBeInTheDocument();
});

test("calls the balance summary route for the user's household", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockResolvedValue(summary);
  render(<WhatDoIOwe />, { wrapper: MemoryRouter });

  await screen.findByRole("region", { name: "Net balance" });
  expect(apiFetch).toHaveBeenCalledWith("/api/households/houseA/balance-summary");
});

test("shows the direct debts from the route", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockResolvedValue(summary);
  render(<WhatDoIOwe />, { wrapper: MemoryRouter });

  const debts = await screen.findByRole("region", { name: "Direct debts" });
  expect(within(debts).getByText("You owe Sean")).toBeInTheDocument();
  expect(within(debts).getByText("$30.00")).toBeInTheDocument();
  expect(within(debts).getByText("You owe Brianna")).toBeInTheDocument();
  expect(within(debts).getByText("$15.00")).toBeInTheDocument();
});

// #214: OC1 test 2 shows a paid expense with the user's share.
test("shows expenses and marks the one I paid", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockResolvedValue({
    ...summary,
    expenses: [
      {
        id: "groceries",
        date: "2026-12-02",
        description: "Groceries",
        amountCents: 120000,
        payerId: "sam",
        paidByMe: true,
        myShareCents: 1500,
      },
      {
        id: "internet",
        date: "2026-12-01",
        description: "Internet",
        amountCents: 6000,
        payerId: "u2",
        paidByMe: false,
        myShareCents: 2000,
      },
    ],
  });

  render(<WhatDoIOwe />, { wrapper: MemoryRouter });

  const expenses = await screen.findByRole("region", { name: "Expenses" });
  const rows = within(expenses).getAllByRole("listitem");
  expect(rows).toHaveLength(2);

  const groceries = within(rows[0]);
  expect(groceries.getByText("Groceries")).toBeInTheDocument();
  expect(groceries.getByText("2026-12-02")).toBeInTheDocument();
  expect(groceries.getByText("Total $1200.00")).toBeInTheDocument();
  expect(groceries.getByText("My share $15.00")).toBeInTheDocument();
  expect(groceries.getByText("Paid by you")).toBeInTheDocument();

  const internet = within(rows[1]);
  expect(internet.getByText("Internet")).toBeInTheDocument();
  expect(internet.getByText("My share $20.00")).toBeInTheDocument();
  expect(internet.queryByText("Paid by you")).toBeNull();
});


// the Suggested Payments page (#221) doesn't exist yet, so there is no link to it
test("has no Suggested Payments link until that page exists", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockResolvedValue(summary);
  render(<WhatDoIOwe />, { wrapper: MemoryRouter });

  await screen.findByRole("region", { name: "Net balance" });
  expect(screen.queryByRole("link", { name: "Suggested Payments" })).not.toBeInTheDocument();
});

test("shows an error when the user has no household", async () => {
  HouseholdAPI.current.mockResolvedValue({ user: { uid: "pat" }, household: null });
  render(<WhatDoIOwe />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("alert")).toHaveTextContent("You are not in a household");
  expect(apiFetch).not.toHaveBeenCalled();
});

test("shows an error when the request fails", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockRejectedValue(new Error("Server error"));
  render(<WhatDoIOwe />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("alert")).toHaveTextContent("Server error");
});
