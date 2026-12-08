import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Household from "./Household";
import { apiFetch, HouseholdAPI } from "../api";

// #187: a member sees their household, someone with no household sees the two forms
jest.mock("../api", () => ({
  apiFetch: jest.fn(),
  HouseholdAPI: { current: jest.fn(), create: jest.fn() },
}));

const member = {
  user: { uid: "alex", username: "Alex" },
  household: { id: "houseA", name: "Apartment A", adminId: "alex", inviteCode: "ABCD2345" },
  members: [
    { uid: "alex", username: "Alex" },
    { uid: "sam", username: "Sam" },
  ],
};

const noHousehold = { user: { uid: "pat", username: "Pat" }, household: null, members: [] };

function expectNoForms() {
  expect(screen.queryByRole("button", { name: "Create Household" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Join household" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "Household name" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "Invite code" })).not.toBeInTheDocument();
}

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
});

test("a member sees the household name, the members and the invite code, not the forms", async () => {
  HouseholdAPI.current.mockResolvedValue(member);
  apiFetch.mockResolvedValue({ id: "houseA", inviteCode: "ABCD2345" });

  render(<Household />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("heading", { name: "Apartment A" })).toBeInTheDocument();
  expect(screen.getByText("Alex")).toBeInTheDocument();
  expect(screen.getByText("Sam")).toBeInTheDocument();
  expect(await screen.findByText("ABCD2345")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copy" })).toHaveClass("frontend-button");
  expectNoForms();
});

test("someone with no household sees the create and join forms", async () => {
  HouseholdAPI.current.mockResolvedValue(noHousehold);

  render(<Household />, { wrapper: MemoryRouter });

  expect(await screen.findByRole("button", { name: "Create Household" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Household name" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Join household" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Invite code" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Invite Code" })).not.toBeInTheDocument();
  expect(apiFetch).not.toHaveBeenCalled();
});

test("after creating a household the member view shows", async () => {
  HouseholdAPI.current
    .mockResolvedValueOnce(noHousehold)
    .mockResolvedValueOnce({
      user: { uid: "pat", username: "Pat" },
      household: { id: "houseB", name: "Our Place", adminId: "pat" },
      members: [{ uid: "pat", username: "Pat" }],
    });
  HouseholdAPI.create.mockResolvedValue({ household: { id: "houseB", name: "Our Place" } });
  apiFetch.mockResolvedValue({ id: "houseB", inviteCode: "NEWC0DE1" });

  render(<Household />, { wrapper: MemoryRouter });

  fireEvent.change(await screen.findByRole("textbox", { name: "Household name" }), {
    target: { value: "Our Place" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create Household" }));

  expect(await screen.findByRole("heading", { name: "Our Place" })).toBeInTheDocument();
  expect(HouseholdAPI.create).toHaveBeenCalledWith("Our Place");
  expect(await screen.findByText("Pat")).toBeInTheDocument();
  expect(await screen.findByText("NEWC0DE1")).toBeInTheDocument();
  expectNoForms();
});

test("after joining with a code the member view shows", async () => {
  HouseholdAPI.current
    .mockResolvedValueOnce(noHousehold)
    .mockResolvedValueOnce({
      user: { uid: "pat", username: "Pat" },
      household: { id: "houseC", name: "Maple House", adminId: "sam" },
      members: [
        { uid: "sam", username: "Sam" },
        { uid: "pat", username: "Pat" },
      ],
    });
  apiFetch.mockImplementation((path) =>
    Promise.resolve(
      path === "/api/households/join"
        ? { id: "houseC", name: "Maple House", inviteCode: "JOIN1234" }
        : { id: "houseC", inviteCode: "JOIN1234" },
    ),
  );

  render(<Household />, { wrapper: MemoryRouter });

  fireEvent.change(await screen.findByRole("textbox", { name: "Invite code" }), {
    target: { value: "join1234" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Join household" }));

  expect(await screen.findByRole("heading", { name: "Maple House" })).toBeInTheDocument();
  expect(apiFetch).toHaveBeenCalledWith("/api/households/join", {
    method: "POST",
    body: { inviteCode: "join1234" },
  });
  expect(await screen.findByText("Sam")).toBeInTheDocument();
  expect(await screen.findByText("JOIN1234")).toBeInTheDocument();
  expectNoForms();
});
