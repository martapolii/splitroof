import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Assistant from "./Assistant";
import { AssistantAPI, HouseholdAPI } from "../api.js";

// No real API in tests
jest.mock("../api.js", () => ({ HouseholdAPI: { current: jest.fn() }, AssistantAPI: { ask: jest.fn() } }));
jest.mock("aos", () => ({ init: jest.fn() }));

const current = { user: { uid: "alex", username: "Alex" }, household: { id: "houseA", name: "Apartment A" } };

beforeEach(() => {
  jest.clearAllMocks();
});

test("asks the question and shows the loading message, then the answer", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  let reply;
  AssistantAPI.ask.mockReturnValue(new Promise((resolve) => { reply = resolve; }));
  render(<Assistant />, { wrapper: MemoryRouter });

  fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Who owes me?" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));

  expect(await screen.findByText("Thinking...")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  expect(AssistantAPI.ask).toHaveBeenCalledWith("houseA", "Who owes me?");

  reply({ answer: "Sam owes you $20.00" });
  expect(await screen.findByText("Sam owes you $20.00")).toBeInTheDocument();
  expect(screen.queryByText("Thinking...")).not.toBeInTheDocument();
});

test("shows an error when the assistant can't answer", async () => {
  HouseholdAPI.current.mockResolvedValue(current);
  AssistantAPI.ask.mockRejectedValue(new Error("Assistant is not available"));
  render(<Assistant />, { wrapper: MemoryRouter });

  fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Who owes me?" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Assistant is not available");
});

test("doesn't send an empty question", async () => {
  render(<Assistant />, { wrapper: MemoryRouter });

  fireEvent.click(screen.getByRole("button", { name: "Ask" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Type a question first.");
  expect(AssistantAPI.ask).not.toHaveBeenCalled();
});
