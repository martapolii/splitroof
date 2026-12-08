import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HouseholdAPI } from "../api.js";
import SettleUp from "./SettleUp.jsx";

jest.mock("../api.js", () => ({
  HouseholdAPI: { current: jest.fn(), balanceSummary: jest.fn(), createSettlement: jest.fn() },
}));
jest.mock("aos", () => ({ init: jest.fn() }));
jest.mock("../components/Hero.jsx", () => () => null);

function owed(direct, suggested) {
  return {
    directDebts: [{ userId: "alex", username: "Alex", amountCents: direct, direction: "iOwe" }],
    netBalanceCents: -direct,
    suggestedPayments: [{ payerId: "sam", receiverId: "alex", amountCents: suggested }],
    payments: [],
  };
}

test("retries an uncertain save with its original ID, then starts a new payment from the refreshed amounts", async () => {
  HouseholdAPI.current.mockResolvedValue({ household: { id: "houseA" }, user: { uid: "sam" } });
  HouseholdAPI.balanceSummary.mockResolvedValueOnce(owed(5000, 6000)).mockResolvedValue(owed(3000, 4000));
  HouseholdAPI.createSettlement.mockRejectedValueOnce(new Error("Connection lost")).mockResolvedValue({});
  render(<MemoryRouter><SettleUp /></MemoryRouter>);

  const amount = await screen.findByLabelText("Amount");
  const save = screen.getByRole("button", { name: "Record payment" });
  fireEvent.change(amount, { target: { value: "20.00" } });
  fireEvent.click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
  const first = HouseholdAPI.createSettlement.mock.calls[0][1];
  expect(first).toMatchObject({
    receiverId: "alex", amountCents: 2000, expectedDirectCents: 5000,
    expectedSuggestedCents: 6000, requestId: expect.any(String),
  });

  fireEvent.click(save);
  await screen.findByText("Payment recorded.");
  expect(HouseholdAPI.createSettlement.mock.calls[1][1]).toEqual(first);

  fireEvent.change(amount, { target: { value: "20.00" } });
  fireEvent.click(save);
  await waitFor(() => expect(HouseholdAPI.createSettlement).toHaveBeenCalledTimes(3));
  const next = HouseholdAPI.createSettlement.mock.calls[2][1];
  expect(next).toMatchObject({ expectedDirectCents: 3000, expectedSuggestedCents: 4000, amountCents: 2000 });
  expect(next.requestId).not.toBe(first.requestId);
});
