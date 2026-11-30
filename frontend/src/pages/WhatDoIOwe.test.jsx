import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import WhatDoIOwe from "./WhatDoIOwe";

jest.mock("aos", () => ({ init: jest.fn() }));

test("shows net balance, balance breakdown parts that add up to -$45.00, and Suggested Payments link", async () => {
  render(<WhatDoIOwe />, { wrapper: MemoryRouter });

  const netSection = await screen.findByRole("region", { name: "Net balance" });
  expect(within(netSection).getByText("You owe $45.00")).toBeInTheDocument();

  const breakdownSection = screen.getByRole("region", { name: "How the balance was worked out" });
  expect(within(breakdownSection).getByText("What I paid")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("+$60.00")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("My shares")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("-$115.00")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("Payments I made")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("+$20.00")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("Payments I received")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("-$10.00")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("Net balance total")).toBeInTheDocument();
  expect(within(breakdownSection).getByText("You owe $45.00")).toBeInTheDocument();

  const suggestedLink = screen.getByRole("link", { name: "Suggested Payments" });
  expect(suggestedLink).toHaveAttribute("href", "/suggested-payments");
});