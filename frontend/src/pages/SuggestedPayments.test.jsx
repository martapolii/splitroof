import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { apiFetch, HouseholdAPI } from "../api.js";
import SuggestedPayments from "./SuggestedPayments";

jest.mock("../api.js", () => ({
  apiFetch: jest.fn(),
  HouseholdAPI: { current: jest.fn(), amountsOwed: jest.fn() },
}));
jest.mock("aos", () => ({ init: jest.fn() }));
// #221: Mock the Hero animation because jsdom lacks matchMedia.
jest.mock("../components/Hero.jsx", () => () => null);

const bPaysA = {
  payerId: "B",
  payerUsername: "B",
  receiverId: "A",
  receiverUsername: "A",
  amountCents: 3000,
};
const cPaysA = { ...bPaysA, payerId: "C", payerUsername: "C" };

beforeEach(() => {
  jest.clearAllMocks();
  HouseholdAPI.current.mockResolvedValue({
    user: { uid: "B", username: "B" },
    household: { id: "houseA" },
  });
  HouseholdAPI.amountsOwed.mockResolvedValue({
    iOwe: [{ userId: "A", username: "A", amountCents: 3000 }],
  });
});

// #221: OC2 test 1 displays both rows and links the signed-in payer's row.
test("shows my payment first and passes the recipient and cents to Settle Up", async () => {
  apiFetch.mockResolvedValue({ payments: [cPaysA, bPaysA] });
  render(<SuggestedPayments />, { wrapper: MemoryRouter });

  const panel = await screen.findByRole("region", { name: "Household payment suggestions" });
  const rows = within(panel).getAllByRole("row").slice(1);

  expect(rows.map((row) => within(row).getByRole("rowheader").textContent))
    .toEqual(["B", "C"]);
  expect(within(rows[0]).getByText("$30.00")).toBeInTheDocument();
  expect(within(rows[1]).getByText("$30.00")).toBeInTheDocument();
  expect(within(rows[0]).getByRole("link", { name: "Settle Up" }))
    .toHaveAttribute("href", "/settle?memberId=A&amountCents=3000");
  expect(within(rows[1]).queryByRole("link", { name: "Settle Up" })).toBeNull();
});

test("explains why my indirect payment has no Settle Up link", async () => {
  apiFetch.mockResolvedValue({
    payments: [{ ...bPaysA, receiverId: "C", receiverUsername: "C" }],
  });
  render(<SuggestedPayments />, { wrapper: MemoryRouter });

  expect(await screen.findByText("Settle Up is unavailable for this payment."))
    .toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Settle Up" })).toBeNull();
});

test("keeps suggestions visible if checking Settle Up recipients fails", async () => {
  apiFetch.mockResolvedValue({ payments: [bPaysA] });
  HouseholdAPI.amountsOwed.mockRejectedValue(new Error("Request failed"));
  render(<SuggestedPayments />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("alert"))
    .toHaveTextContent("Could not check which payments can open Settle Up.");
  expect(screen.getByText("$30.00")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Settle Up" })).toBeNull();
});

test("shows a clear message when everyone is settled up", async () => {
  apiFetch.mockResolvedValue({ payments: [] });
  render(<SuggestedPayments />, { wrapper: MemoryRouter });

  expect(await screen.findByText("Everyone is settled up. No payments are needed."))
    .toBeInTheDocument();
  expect(HouseholdAPI.amountsOwed).not.toHaveBeenCalled();
});