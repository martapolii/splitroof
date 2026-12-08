import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "./Dashboard";
import { HouseholdAPI } from "../api.js";

jest.mock("../api.js", () => ({ HouseholdAPI: { current: jest.fn() } }));
jest.mock("aos", () => ({ init: jest.fn() }));

const household = {
  user: { uid: "alex", username: "Alex" },
  household: { id: "houseA", name: "Apartment A", adminId: "alex", memberIds: ["alex", "sam"], inviteCode: "AAAAAAAA" },
  members: [{ uid: "alex", username: "Alex" }, { uid: "sam", username: "Sam" }],
  month: "2026-11",
  spentCents: 11000,
  balanceCents: 0,
  byCategory: [{ category: "Rent", totalCents: 9000 }, { category: "Groceries", totalCents: 2000 }],
  byMember: [
    { uid: "alex", username: "Alex", totalCents: 4000, categories: [{ category: "Rent", totalCents: 3000 }, { category: "Groceries", totalCents: 1000 }] },
    { uid: "sam", username: "Sam", totalCents: 7000, categories: [{ category: "Rent", totalCents: 6000 }, { category: "Groceries", totalCents: 1000 }] },
  ],
};

// rows under a member are table rows with class category-row
const categoryRows = () => document.querySelectorAll("tr.category-row");

test("clicking a member shows their categories and clicking again hides them", async () => {
  HouseholdAPI.current.mockResolvedValue(household);
  render(<Dashboard />, { wrapper: MemoryRouter });

  const sam = await screen.findByRole("button", { name: "Sam" });
  expect(categoryRows()).toHaveLength(0);

  // like a real user, click after the page has settled (longer than the 280ms drop delay)
  await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
  fireEvent.click(sam);
  await waitFor(() => expect(categoryRows()).toHaveLength(2));
  const rows = [...categoryRows()].map((row) => row.textContent);
  expect(rows).toEqual(["Rent$60.00", "Groceries$10.00"]);
  await waitFor(() => expect(categoryRows()[0]).toHaveClass("is-open"));

  fireEvent.click(screen.getByRole("button", { name: "Sam" }));
  await waitFor(() => expect(categoryRows()).toHaveLength(0));
});

test("with reduced motion the rows show and hide at once", async () => {
  const original = window.matchMedia;
  window.matchMedia = (query) => ({
    matches: query.includes("reduce"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  });

  try {
    HouseholdAPI.current.mockResolvedValue(household);
    render(<Dashboard />, { wrapper: MemoryRouter });

    const alex = await screen.findByRole("button", { name: "Alex" });
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    fireEvent.click(alex);
    expect(categoryRows()).toHaveLength(2);
    expect(categoryRows()[0]).toHaveClass("is-open");
    expect(categoryRows()[0]).toHaveTextContent("$30.00");

    fireEvent.click(screen.getByRole("button", { name: "Alex" }));
    expect(categoryRows()).toHaveLength(0);
  } finally {
    window.matchMedia = original;
  }
});
