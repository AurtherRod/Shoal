import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WhatsNewModal } from "@/components/dialogs/WhatsNewModal";

const defaultProps = {
  isOpen: true,
  onDismiss: vi.fn(),
  buildNumber: "1.2.3",
  changes: ["Added new feature", "Fixed a bug", "Improved performance"],
};

describe("WhatsNewModal", () => {
  it("renders nothing when isOpen is false", () => {
    const { container } = render(
      <WhatsNewModal {...defaultProps} isOpen={false} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("renders the modal when isOpen is true", () => {
    render(<WhatsNewModal {...defaultProps} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("displays the sparkle icon", () => {
    render(<WhatsNewModal {...defaultProps} />);
    // Lucide Sparkles renders an SVG
    const dialog = screen.getByRole("dialog");
    const svg = dialog.querySelector("svg");
    expect(svg).toBeInTheDocument();
  });

  it("displays the build number", () => {
    render(<WhatsNewModal {...defaultProps} />);
    expect(screen.getByText("Build 1.2.3")).toBeInTheDocument();
  });

  it("displays the title 'What's new'", () => {
    render(<WhatsNewModal {...defaultProps} />);
    expect(screen.getByText("What's new")).toBeInTheDocument();
  });

  it("displays all changes as bullet list items", () => {
    render(<WhatsNewModal {...defaultProps} />);
    expect(screen.getByText("Added new feature")).toBeInTheDocument();
    expect(screen.getByText("Fixed a bug")).toBeInTheDocument();
    expect(screen.getByText("Improved performance")).toBeInTheDocument();
  });

  it("renders a 'Got it' button", () => {
    render(<WhatsNewModal {...defaultProps} />);
    expect(screen.getByRole("button", { name: "Got it" })).toBeInTheDocument();
  });

  it("calls onDismiss when 'Got it' button is clicked", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(<WhatsNewModal {...defaultProps} onDismiss={onDismiss} />);

    await user.click(screen.getByRole("button", { name: "Got it" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("calls onDismiss when backdrop is clicked", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    const { container } = render(
      <WhatsNewModal {...defaultProps} onDismiss={onDismiss} />,
    );

    // Click the backdrop (the aria-hidden sibling div)
    const backdrop = container.querySelector("[aria-hidden='true']")!;
    await user.click(backdrop);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("does not call onDismiss when clicking inside the modal", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(<WhatsNewModal {...defaultProps} onDismiss={onDismiss} />);

    await user.click(screen.getByText("What's new"));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("calls onDismiss when Escape key is pressed", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(<WhatsNewModal {...defaultProps} onDismiss={onDismiss} />);

    await user.keyboard("{Escape}");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("has aria-modal and aria-labelledby for accessibility", () => {
    render(<WhatsNewModal {...defaultProps} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("aria-labelledby", "whats-new-title");
  });

  it("focuses the 'Got it' button on mount", () => {
    render(<WhatsNewModal {...defaultProps} />);
    expect(screen.getByRole("button", { name: "Got it" })).toHaveFocus();
  });

  it("traps focus on Tab key press", async () => {
    const user = userEvent.setup();
    render(<WhatsNewModal {...defaultProps} />);

    const button = screen.getByRole("button", { name: "Got it" });
    expect(button).toHaveFocus();

    await user.tab();
    // Focus should remain on the button (focus trap)
    expect(button).toHaveFocus();
  });
});
