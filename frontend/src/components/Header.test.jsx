import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Header from "./Header";

jest.mock("./LogoutButton", () => () => <button type="button">Log out</button>);

test("includes a link to Budgets in the navigation", () => {
  render(<Header />, { wrapper: MemoryRouter });

  const budgetLinks = screen.getAllByRole("link", { name: "Budgets" });
  expect(budgetLinks.length).toBeGreaterThan(0);
  budgetLinks.forEach((link) => {
    expect(link).toHaveAttribute("href", "/budgets");
  });
});