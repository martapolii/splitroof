import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Header from "./Header";

jest.mock("./LogoutButton", () => () => <button type="button">Log out</button>);

// #187: Balances, Settle Up and Budgets are groups in the menu
function renderAt(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Header />
    </MemoryRouter>,
  );
}

test("the Balances group shows as active on one of its pages", () => {
  renderAt("/what-i-owe");

  expect(screen.getByRole("button", { name: "Balances" })).toHaveClass("active");
  expect(screen.getByRole("button", { name: "Budgets" })).not.toHaveClass("active");
});

test("a group opens on click with its links and closes on Escape", () => {
  renderAt("/what-i-owe");

  const group = screen.getByRole("button", { name: "Balances" });
  expect(group).toHaveAttribute("aria-expanded", "false");
  expect(group).toHaveAttribute("aria-haspopup", "true");

  fireEvent.click(group);
  expect(group).toHaveAttribute("aria-expanded", "true");

  const panel = document.getElementById(group.getAttribute("aria-controls"));
  const links = within(panel).getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual([
    "Balances",
    "Who Owes Me",
    "What Do I Owe",
    "Suggested Payments",
  ]);
  expect(within(panel).getByRole("link", { name: "What Do I Owe" })).toHaveAttribute("href", "/what-i-owe");

  fireEvent.keyDown(document, { key: "Escape" });
  expect(group).toHaveAttribute("aria-expanded", "false");
  expect(panel).not.toBeVisible();
  expect(group).toHaveFocus();
});

test("only one group is open at a time and a click outside closes it", () => {
  renderAt("/dashboard");

  const balances = screen.getByRole("button", { name: "Balances" });
  const settle = screen.getByRole("button", { name: "Settle Up" });

  fireEvent.click(balances);
  fireEvent.click(settle);
  expect(balances).toHaveAttribute("aria-expanded", "false");
  expect(settle).toHaveAttribute("aria-expanded", "true");

  fireEvent.mouseDown(document.body);
  expect(settle).toHaveAttribute("aria-expanded", "false");
});

test("the menu has Assistant and Settlement History", () => {
  renderAt("/dashboard");

  expect(screen.getAllByRole("link", { name: "Assistant" })[0]).toHaveAttribute("href", "/assistant");
  expect(screen.getAllByRole("link", { name: "Settlement History" })[0]).toHaveAttribute(
    "href",
    "/settlement-history",
  );
});

// #212: Settle Up is in the menu
test("the Settle Up group links to the Settle Up form", () => {
  renderAt("/dashboard");

  fireEvent.click(screen.getByRole("button", { name: "Settle Up" }));
  expect(screen.getAllByRole("link", { name: "Settle Up" })[0]).toHaveAttribute("href", "/settle");
});

test("a group closes after one of its links is chosen", () => {
  renderAt("/dashboard");

  const group = screen.getByRole("button", { name: "Budgets" });
  fireEvent.click(group);
  const panel = document.getElementById(group.getAttribute("aria-controls"));
  fireEvent.click(within(panel).getByRole("link", { name: "Budget Progress" }));

  expect(group).toHaveAttribute("aria-expanded", "false");
  expect(group).toHaveClass("active");
});
