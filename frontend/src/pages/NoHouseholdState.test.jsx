import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { apiFetch, HouseholdAPI } from "../api.js";
import AddExpense from "./AddExpense";
import BudgetProgress from "./BudgetProgress";
import Dashboard from "./Dashboard";
import SettleUp from "./SettleUp";
import SuggestedPayments from "./SuggestedPayments";
import WhatDoIOwe from "./WhatDoIOwe";
import WhoOwesMe from "./WhoOwesMe";

// #187: every page shows its header and the same panel when the user has no household
jest.mock("../api.js", () => ({
  apiFetch: jest.fn(),
  HouseholdAPI: {
    current: jest.fn(),
    owedToMe: jest.fn(),
    balanceSummary: jest.fn(),
    amountsOwed: jest.fn(),
  },
}));
jest.mock("../firebase.js", () => ({ auth: { currentUser: { uid: "pat" } } }));
jest.mock("aos", () => ({ init: jest.fn() }));

const noHousehold = { user: { uid: "pat", username: "pat" }, household: null, members: [] };

beforeEach(() => {
  jest.clearAllMocks();
  HouseholdAPI.current.mockResolvedValue(noHousehold);
  apiFetch.mockResolvedValue(noHousehold);
});

const pages = [
  ["Dashboard", Dashboard, "Create or Join a Household"],
  ["Add an Expense", AddExpense, "Go to Household"],
  ["Settle Up", SettleUp, "Go to Household"],
  ["Who Owes Me", WhoOwesMe, "Go to Household"],
  ["Suggested Payments", SuggestedPayments, "Go to Household"],
  ["What Do I Owe", WhatDoIOwe, "Go to Household"],
  ["Budget Progress", BudgetProgress, "Go to Household"],
];

test.each(pages)("%s shows its header and the no-household panel", async (title, Page, linkText) => {
  render(<Page />, { wrapper: MemoryRouter });

  expect(await screen.findByText(/You are not in a household yet\./)).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: linkText })).toHaveAttribute("href", "/household");
  expect(screen.queryByText("Set up your household")).toBeNull();
});
