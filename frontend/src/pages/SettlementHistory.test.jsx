import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SettlementHistory from "./SettlementHistory";
import { HouseholdAPI } from "../api";

jest.mock("../api", () => ({
  HouseholdAPI: {
    current: jest.fn(),
    settlements: jest.fn(),
  },
}));

describe("SettlementHistory page (#113)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    HouseholdAPI.current.mockResolvedValue({
      household: { id: "houseA", name: "Apartment A" },
    });
  });

  it("displays full and partial settlements with date, payer, receiver, and amount, with no undo/delete actions", async () => {
    HouseholdAPI.settlements.mockResolvedValue([
      {
        id: "s1",
        householdId: "houseA",
        date: "2026-12-03",
        payerId: "u1",
        payerUsername: "alex",
        receiverId: "u2",
        receiverUsername: "brianna",
        amountCents: 10000,
      },
      {
        id: "s2",
        householdId: "houseA",
        date: "2026-12-01",
        payerId: "u2",
        payerUsername: "brianna",
        receiverId: "u1",
        receiverUsername: "alex",
        amountCents: 2550,
      },
    ]);

    render(
      <MemoryRouter>
        <SettlementHistory />
      </MemoryRouter>
    );

    expect(await screen.findByText("Apartment A")).toBeInTheDocument();

    expect(screen.getByText("2026-12-03")).toBeInTheDocument();
    expect(screen.getByText("$100.00")).toBeInTheDocument();

    expect(screen.getByText("2026-12-01")).toBeInTheDocument();
    expect(screen.getByText("$25.50")).toBeInTheDocument();

    expect(screen.getAllByText("alex")).toHaveLength(2);
    expect(screen.getAllByText("brianna")).toHaveLength(2);

    expect(screen.queryByRole("button", { name: /undo|delete|remove/i })).not.toBeInTheDocument();
  });

  it("shows an empty state when there are no settlements", async () => {
    HouseholdAPI.settlements.mockResolvedValue([]);

    render(
      <MemoryRouter>
        <SettlementHistory />
      </MemoryRouter>
    );

    expect(await screen.findByText(/no settlements recorded yet/i)).toBeInTheDocument();
  });
});