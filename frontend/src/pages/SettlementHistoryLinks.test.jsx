import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HouseholdAPI } from "../api.js";
import SettleUp from "./SettleUp.jsx";
import WhoOwesMe from "./WhoOwesMe.jsx";

// #236: Settlement History opens from Who Owes Me and from Settle Up
jest.mock("../api.js", () => ({
  HouseholdAPI: {
    current: jest.fn(),
    owedToMe: jest.fn(),
    balanceSummary: jest.fn(),
  },
}));
jest.mock("aos", () => ({ init: jest.fn() }));
jest.mock("../components/Hero.jsx", () => () => null);

beforeEach(() => {
  jest.clearAllMocks();
  HouseholdAPI.current.mockResolvedValue({
    household: { id: "houseA", name: "Apartment A" },
    user: { uid: "sam" },
    balanceCents: 0,
  });
});

test("Who Owes Me links to Settlement History", async () => {
  HouseholdAPI.owedToMe.mockResolvedValue({ owedToMe: [], totalCents: 0 });
  render(<WhoOwesMe />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("link", { name: "Settlement History" })).toHaveAttribute(
    "href",
    "/settlement-history"
  );
});

test("Settle Up links to Settlement History, even when nothing is owed", async () => {
  HouseholdAPI.balanceSummary.mockResolvedValue({
    directDebts: [],
    suggestedPayments: [],
    payments: [],
    netBalanceCents: 0,
  });
  render(<SettleUp />, { wrapper: MemoryRouter });

  expect(await screen.findByText("You don't owe anyone right now.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Settlement History" })).toHaveAttribute(
    "href",
    "/settlement-history"
  );
});
