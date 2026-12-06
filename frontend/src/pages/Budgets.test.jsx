import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Budgets from "./Budgets";
import { BudgetAPI, HouseholdAPI } from "../api";
import { DEFAULT_CATEGORIES } from "../categories";

jest.mock("../api", () => ({
  HouseholdAPI: {
    current: jest.fn(),
  },
  BudgetAPI: {
    list: jest.fn(),
    save: jest.fn(),
  },
}));

describe("Budgets page (#86)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    HouseholdAPI.current.mockResolvedValue({
      household: { id: "houseA", name: "Apartment A" },
    });
    BudgetAPI.list.mockResolvedValue([]);
  });

  it("lists all 6 default categories and saves and updates a monthly limit", async () => {
    BudgetAPI.save
      .mockResolvedValueOnce({
        id: "b1",
        householdId: "houseA",
        category: "Groceries",
        month: "2026-12",
        limitCents: 20000,
      })
      .mockResolvedValueOnce({
        id: "b1",
        householdId: "houseA",
        category: "Groceries",
        month: "2026-12",
        limitCents: 25000,
      });

    render(
      <MemoryRouter>
        <Budgets />
      </MemoryRouter>
    );

    await screen.findByText("Apartment A");

    expect(screen.getByRole("link", { name: "View Budget Progress" })).toHaveAttribute(
      "href",
      "/budget-progress"
    );

    for (const category of DEFAULT_CATEGORIES) {
      const matches = await screen.findAllByText(category);
      expect(matches.length).toBeGreaterThanOrEqual(1);
    }

    const inputEl = document.getElementById("limit-Groceries");
    const saveButtons = screen.getAllByRole("button", { name: /^save$/i });
    const groceriesIndex = DEFAULT_CATEGORIES.indexOf("Groceries");

    fireEvent.change(inputEl, { target: { value: "200" } });
    fireEvent.click(saveButtons[groceriesIndex]);

    await waitFor(() => {
      expect(BudgetAPI.save).toHaveBeenCalledWith("houseA", {
        category: "Groceries",
        month: expect.stringMatching(/^\d{4}-\d{2}$/),
        limitCents: 20000,
      });
    });
    expect(screen.getByTestId("saved-limit-Groceries")).toHaveTextContent("$200.00 / month");

    fireEvent.change(inputEl, { target: { value: "250" } });
    fireEvent.click(saveButtons[groceriesIndex]);

    await waitFor(() => {
      expect(BudgetAPI.save).toHaveBeenLastCalledWith("houseA", {
        category: "Groceries",
        month: expect.stringMatching(/^\d{4}-\d{2}$/),
        limitCents: 25000,
      });
    });
    expect(screen.getByTestId("saved-limit-Groceries")).toHaveTextContent("$250.00 / month");
  });
});