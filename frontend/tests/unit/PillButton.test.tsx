import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { PillButton } from "../../src/components/ui/PillButton";

describe("PillButton", () => {
  it("renders children text", () => {
    render(
      <PillButton active={false} onClick={() => {}}>
        All
      </PillButton>,
    );
    expect(screen.getByRole("button", { name: /all/i })).toBeInTheDocument();
  });

  it("applies active styles when active is true", () => {
    render(
      <PillButton active={true} onClick={() => {}}>
        Lite
      </PillButton>,
    );
    const button = screen.getByRole("button", { name: /lite/i });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button.className).toContain("bg-accent");
    expect(button.className).toContain("text-accent-foreground");
  });

  it("applies inactive styles when active is false", () => {
    render(
      <PillButton active={false} onClick={() => {}}>
        Medium
      </PillButton>,
    );
    const button = screen.getByRole("button", { name: /medium/i });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button.className).toContain("border");
    expect(button.className).toContain("text-gray-600");
    expect(button.className).toContain("bg-transparent");
  });

  it("calls onClick when clicked", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();
    render(
      <PillButton active={false} onClick={handleClick}>
        Click me
      </PillButton>,
    );
    await user.click(screen.getByRole("button", { name: /click me/i }));
    expect(handleClick).toHaveBeenCalledOnce();
  });

  it("renders count when provided and greater than 0", () => {
    render(
      <PillButton active={true} onClick={() => {}} count={5}>
        All
      </PillButton>,
    );
    expect(screen.getByText("(5)")).toBeInTheDocument();
  });

  it("does not render count when count is 0", () => {
    render(
      <PillButton active={true} onClick={() => {}} count={0}>
        All
      </PillButton>,
    );
    expect(screen.queryByText("(0)")).not.toBeInTheDocument();
  });

  it("does not render count when count is not provided", () => {
    const { container } = render(
      <PillButton active={false} onClick={() => {}}>
        All
      </PillButton>,
    );
    // Should not have any parenthesized number
    expect(container.textContent).toBe("All");
  });

  it("has rounded-full and correct sizing classes", () => {
    render(
      <PillButton active={false} onClick={() => {}}>
        Test
      </PillButton>,
    );
    const button = screen.getByRole("button", { name: /test/i });
    expect(button.className).toContain("rounded-full");
    expect(button.className).toContain("px-4");
    expect(button.className).toContain("py-1.5");
  });

  it("has transition-colors for smooth state changes", () => {
    render(
      <PillButton active={false} onClick={() => {}}>
        Test
      </PillButton>,
    );
    const button = screen.getByRole("button", { name: /test/i });
    expect(button.className).toContain("transition-colors");
  });
});
