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

  it("asks for confirmation before clearing a saved limit", async () => {
    const confirmSpy = jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);

    BudgetAPI.list.mockResolvedValue([
      {
        id: "b1",
        householdId: "houseA",
        category: "Groceries",
        month: "2026-12",
        limitCents: 20000,
      },
    ]);
    BudgetAPI.save.mockResolvedValueOnce({
      id: "b1",
      householdId: "houseA",
      category: "Groceries",
      month: "2026-12",
      limitCents: 0,
    });

    render(
      <MemoryRouter>
        <Budgets />
      </MemoryRouter>
    );

    await screen.findByText("Apartment A");

    const inputEl = document.getElementById("limit-Groceries");
    const saveButtons = screen.getAllByRole("button", { name: /^save$/i });
    const groceriesIndex = DEFAULT_CATEGORIES.indexOf("Groceries");

    // Empty the box and click Save -> cancels when confirm returns false
    fireEvent.change(inputEl, { target: { value: "" } });
    fireEvent.click(saveButtons[groceriesIndex]);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(BudgetAPI.save).not.toHaveBeenCalled();

    // Confirming saves 0 and shows "Limit cleared"
    fireEvent.click(saveButtons[groceriesIndex]);
    await waitFor(() => {
      expect(BudgetAPI.save).toHaveBeenCalledWith("houseA", {
        category: "Groceries",
        month: expect.stringMatching(/^\d{4}-\d{2}$/),
        limitCents: 0,
      });
    });
    expect(screen.getByTestId("saved-limit-Groceries")).toHaveTextContent("No limit set");
    expect(screen.getByRole("status")).toHaveTextContent("Limit cleared");

    confirmSpy.mockRestore();
  });

  it("carries over the latest prior month's limit when the current month has none saved", async () => {
    BudgetAPI.list.mockResolvedValue([
      {
        id: "b1",
        householdId: "houseA",
        category: "Rent",
        month: "2026-01",
        limitCents: 150000,
      },
    ]);

    render(
      <MemoryRouter>
        <Budgets />
      </MemoryRouter>
    );

    await screen.findByText("Apartment A");
    expect(screen.getByTestId("saved-limit-Rent")).toHaveTextContent("$1500.00 / month (carried over)");
  });

  it("renders load errors with info-box error styling", async () => {
    HouseholdAPI.current.mockRejectedValueOnce(new Error("Network down"));

    render(
      <MemoryRouter>
        <Budgets />
      </MemoryRouter>
    );

    const alertEl = await screen.findByRole("alert");
    expect(alertEl).toHaveTextContent("Network down");
    expect(alertEl).toHaveClass("info-box", "error");
  });
});