import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Household from "./Household";
import { apiFetch, HouseholdAPI } from "../api";

jest.mock("../api", () => ({
  apiFetch: jest.fn(),
  HouseholdAPI: { current: jest.fn(), create: jest.fn(),createCategory: jest.fn() },
}));

test("shows the current household's invite code after logging back in", async () => {
  // Log Out clears what the browser saved, so the page has to ask the API
  localStorage.clear();
  HouseholdAPI.current.mockResolvedValue({ household: { id: "houseA", name: "Apartment A" }, members: [] });
  apiFetch.mockResolvedValue({ id: "houseA", inviteCode: "ABCD2345" });

  render(<Household />, { wrapper: MemoryRouter });

  expect(await screen.findByText("ABCD2345")).toBeInTheDocument();
  expect(apiFetch).toHaveBeenCalledWith("/api/households/houseA");
});

// Verify admin access, saving Pets, and duplicate feedback ( #245 )
describe("Add Category", () => {
  const household = { id: "houseA", name: "Apartment A", adminId: "alex" };

  beforeEach(() => {
    jest.clearAllMocks();
    apiFetch.mockResolvedValue({ id: "houseA", inviteCode: "ABCD2345" });
  });

  async function openHouseholdAs(uid) {
    HouseholdAPI.current.mockResolvedValue({ household, user: { uid } });
    render(<Household />, { wrapper: MemoryRouter });
    await screen.findByText("ABCD2345");
  }

  test("lets the Household Admin add Pets", async () => {
    HouseholdAPI.createCategory.mockResolvedValue({ customCategories: ["Pets"] });
    await openHouseholdAs("alex");

    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "  Pets  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Category" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Pets was added.");
    expect(HouseholdAPI.createCategory).toHaveBeenCalledWith("houseA", "Pets");
  });

  test("hides the form from a regular household member", async () => {
    await openHouseholdAs("pat");

    expect(screen.queryByLabelText("Category name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Category" })).not.toBeInTheDocument();
  });

  test("shows the duplicate-name error from the API", async () => {
    const message = "A category with that name already exists";
    HouseholdAPI.createCategory.mockRejectedValue(new Error(message));
    await openHouseholdAs("alex");

    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "pETS" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Category" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Category name")).toHaveValue("pETS");
  });
});
