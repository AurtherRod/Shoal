import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SuggestionCard } from "@/components/ui/SuggestionCard";

describe("SuggestionCard", () => {
  it("renders the suggestion text", () => {
    render(
      <SuggestionCard
        text="Help me write a product email."
        onClick={() => {}}
      />,
    );
    expect(
      screen.getByText("Help me write a product email."),
    ).toBeInTheDocument();
  });

  it("has role=button and is focusable", () => {
    render(<SuggestionCard text="Test suggestion" onClick={() => {}} />);
    const card = screen.getByRole("button");
    expect(card).toBeInTheDocument();
    expect(card).toHaveAttribute("tabindex", "0");
  });

  it("calls onClick with the text when clicked", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const text = "What apps are installed in my workspace?";
    render(<SuggestionCard text={text} onClick={onClick} />);

    await user.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledWith(text);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("calls onClick with the text when Enter key is pressed", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const text = "Research competitors and summarize findings.";
    render(<SuggestionCard text={text} onClick={onClick} />);

    const card = screen.getByRole("button");
    card.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledWith(text);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("calls onClick with the text when Space key is pressed", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const text = "Create a pitch deck outline.";
    render(<SuggestionCard text={text} onClick={onClick} />);

    const card = screen.getByRole("button");
    card.focus();
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledWith(text);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("applies the correct styling classes", () => {
    render(<SuggestionCard text="Styled card" onClick={() => {}} />);
    const card = screen.getByRole("button");
    expect(card.className).toContain("border");
    expect(card.className).toContain("rounded-xl");
    expect(card.className).toContain("cursor-pointer");
    expect(card.className).toContain("transition-all");
    expect(card.className).toContain("duration-200");
  });
});
