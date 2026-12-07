import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Budgets from "./Budgets";
import { BudgetAPI, HouseholdAPI } from "../api";

jest.mock("../api", () => ({
  HouseholdAPI: {
    current: jest.fn(),
    categories: jest.fn(),
  },
  BudgetAPI: {
    list: jest.fn(),
    save: jest.fn(),
  },
}));

const categoryResponse = {
  categories: ["Rent", "Utilities", "Groceries", "Household", "Entertainment", "Other", "Pets"],
};

describe("Budgets page (#86)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    HouseholdAPI.current.mockResolvedValue({
      household: { id: "houseA", name: "Apartment A" },
    });
    HouseholdAPI.categories.mockResolvedValue(categoryResponse);
    BudgetAPI.list.mockResolvedValue([]);
  });

  it("lists the default and custom categories and saves and updates a Pets limit", async () => {
    BudgetAPI.save
      .mockResolvedValueOnce({
        id: "b1",
        householdId: "houseA",
        category: "Pets",
        month: "2026-12",
        limitCents: 20000,
      })
      .mockResolvedValueOnce({
        id: "b1",
        householdId: "houseA",
        category: "Pets",
        month: "2026-12",
        limitCents: 25000,
      });

    render(
      <MemoryRouter>
        <Budgets />
      </MemoryRouter>
    );

    await screen.findByText("Apartment A");

    expect(HouseholdAPI.categories).toHaveBeenCalledWith("houseA");
    for (const category of categoryResponse.categories) {
      expect(screen.getByTestId(`saved-limit-${category}`)).toBeInTheDocument();
    }

    // A custom category can save and update its monthly limit (HA5,#248)
    const petsRow = screen.getByTestId("saved-limit-Pets").closest("li");
    const inputEl = within(petsRow).getByLabelText("Monthly limit ($)");
    const saveButton = within(petsRow).getByRole("button", { name: "Save" });

    fireEvent.change(inputEl, { target: { value: "200" } });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(BudgetAPI.save).toHaveBeenCalledWith("houseA", {
        category: "Pets",
        month: expect.stringMatching(/^\d{4}-\d{2}$/),
        limitCents: 20000,
      });
    });
    expect(screen.getByTestId("saved-limit-Pets")).toHaveTextContent("$200.00 / month");

    fireEvent.change(inputEl, { target: { value: "250" } });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(BudgetAPI.save).toHaveBeenLastCalledWith("houseA", {
        category: "Pets",
        month: expect.stringMatching(/^\d{4}-\d{2}$/),
        limitCents: 25000,
      });
    });
    expect(screen.getByTestId("saved-limit-Pets")).toHaveTextContent("$250.00 / month");
  });
});