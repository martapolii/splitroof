import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import BudgetProgress from "./BudgetProgress";
import { HouseholdAPI, apiFetch } from "../api.js";

// No real API in tests
jest.mock("../api.js", () => ({ HouseholdAPI: { current: jest.fn() }, apiFetch: jest.fn() }));
jest.mock("aos", () => ({ init: jest.fn() }));

const current = { user: { uid: "alex", username: "Alex" }, household: { id: "houseA", name: "Apartment A" } };

// The route returns default and custom categories. A null limit means no budget
const progress = {
  month: "2026-11",
  categories: [
    { category: "Rent", spentCents: 0, limitCents: null, leftCents: null },
    { category: "Utilities", spentCents: 0, limitCents: null, leftCents: null },
    { category: "Groceries", spentCents: 12000, limitCents: 20000, leftCents: 8000 },
    { category: "Household", spentCents: 0, limitCents: null, leftCents: null },
    { category: "Entertainment", spentCents: 0, limitCents: null, leftCents: null },
    { category: "Other", spentCents: 0, limitCents: null, leftCents: null },
    { category: "Pets", spentCents: 9000, limitCents: 10000, leftCents: 1000 },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
});

test("shows the month and each category from the budget route", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockResolvedValue(progress);
  render(<BudgetProgress />, { wrapper: MemoryRouter });

  expect(await screen.findByText("Month: 2026-11")).toBeInTheDocument();

  const groceries = screen.getByRole("heading", { name: "Groceries" }).closest(".progress-card");
  expect(within(groceries).getByText("$120.00 spent of $200.00, $80.00 left (60%)")).toBeInTheDocument();

  const rent = screen.getByRole("heading", { name: "Rent" }).closest(".progress-card");
  expect(within(rent).getByText("No budget set. Spent so far: $0.00")).toBeInTheDocument();

  // Custom categories show progress and warnings from the same API response (HA5,#248)
  const pets = screen.getByRole("heading", { name: "Pets" }).closest(".progress-card");
  expect(within(pets).getByText("$90.00 spent of $100.00, $10.00 left (90%)")).toBeInTheDocument();
  expect(within(pets).getByRole("alert")).toHaveTextContent(
    "Warning: you have used 90% of the Pets budget."
  );
});

test("calls the budget route for the user's household", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockResolvedValue(progress);
  render(<BudgetProgress />, { wrapper: MemoryRouter });

  await screen.findByText("Month: 2026-11");
  expect(apiFetch).toHaveBeenCalledWith("/api/households/houseA/budget-progress");
});

test("shows an error when the user has no household", async () => {
  HouseholdAPI.current.mockResolvedValue({ user: { uid: "pat" }, household: null });
  render(<BudgetProgress />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("alert")).toHaveTextContent("You are not in a household");
  expect(apiFetch).not.toHaveBeenCalled();
});

test("shows an error when the request fails", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  apiFetch.mockRejectedValue(new Error("Server error"));
  render(<BudgetProgress />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("alert")).toHaveTextContent("Server error");
});
