import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ModeToggle } from "@/components/ui/ModeToggle";

describe("ModeToggle", () => {
  it("renders Chat and Agent buttons", () => {
    render(<ModeToggle mode="chat" onChange={() => {}} />);
    expect(screen.getByText("Chat")).toBeInTheDocument();
    expect(screen.getByText("Agent")).toBeInTheDocument();
  });

  it("marks Chat as active when mode is chat", () => {
    render(<ModeToggle mode="chat" onChange={() => {}} />);
    const chatBtn = screen.getByText("Chat");
    const agentBtn = screen.getByText("Agent");
    expect(chatBtn).toHaveAttribute("aria-checked", "true");
    expect(agentBtn).toHaveAttribute("aria-checked", "false");
  });

  it("marks Agent as active when mode is agent", () => {
    render(<ModeToggle mode="agent" onChange={() => {}} />);
    const chatBtn = screen.getByText("Chat");
    const agentBtn = screen.getByText("Agent");
    expect(chatBtn).toHaveAttribute("aria-checked", "false");
    expect(agentBtn).toHaveAttribute("aria-checked", "true");
  });

  it('calls onChange with "agent" when Agent is clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ModeToggle mode="chat" onChange={onChange} />);

    await user.click(screen.getByText("Agent"));
    expect(onChange).toHaveBeenCalledWith("agent");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('calls onChange with "chat" when Chat is clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ModeToggle mode="agent" onChange={onChange} />);

    await user.click(screen.getByText("Chat"));
    expect(onChange).toHaveBeenCalledWith("chat");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("applies active styling to the selected segment", () => {
    render(<ModeToggle mode="chat" onChange={() => {}} />);
    const chatBtn = screen.getByText("Chat");
    const agentBtn = screen.getByText("Agent");

    expect(chatBtn.className).toContain("bg-accent");
    expect(chatBtn.className).toContain("text-white");
    expect(agentBtn.className).toContain("bg-transparent");
    expect(agentBtn.className).toContain("text-gray-600");
  });

  it("has a radiogroup role on the container", () => {
    render(<ModeToggle mode="chat" onChange={() => {}} />);
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
  });
});
