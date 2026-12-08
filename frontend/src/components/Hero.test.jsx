import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Hero from "./Hero";

// #187: jsdom has no matchMedia, Hero should treat that as reduced motion
test("renders its label and subtext when window.matchMedia is missing", () => {
  const saved = window.matchMedia;
  delete window.matchMedia;

  try {
    render(
      <Hero label="Who Owes Me" fixedLine="Who Owes Me" subtext="Members who still owe you." />,
      { wrapper: MemoryRouter },
    );

    expect(screen.getByRole("heading", { level: 1, name: "Who Owes Me" })).toBeInTheDocument();
    expect(screen.getByText("Members who still owe you.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Introduction" })).toHaveClass("is-still");
  } finally {
    if (saved) window.matchMedia = saved;
  }
});
