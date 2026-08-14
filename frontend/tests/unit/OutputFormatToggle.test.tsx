import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { OutputFormatToggle } from "../../src/components/ui/OutputFormatToggle";
import type { OutputFormat } from "../../src/stores/uiStore";

const ALL_FORMATS: OutputFormat[] = [
  "Auto",
  "PDF",
  "Doc",
  "Markdown",
  "Deck",
  "Sheet",
  "Website",
];

describe("OutputFormatToggle", () => {
  it("renders all format options", () => {
    const onChange = vi.fn();
    render(<OutputFormatToggle selected="Auto" onChange={onChange} />);

    for (const format of ALL_FORMATS) {
      expect(screen.getByRole("radio", { name: format })).toBeInTheDocument();
    }
  });

  it("marks selected format with aria-checked true", () => {
    const onChange = vi.fn();
    render(<OutputFormatToggle selected="PDF" onChange={onChange} />);

    const pdfButton = screen.getByRole("radio", { name: "PDF" });
    expect(pdfButton).toHaveAttribute("aria-checked", "true");

    const autoButton = screen.getByRole("radio", { name: "Auto" });
    expect(autoButton).toHaveAttribute("aria-checked", "false");
  });

  it("applies purple filled styling to selected pill", () => {
    const onChange = vi.fn();
    render(<OutputFormatToggle selected="Markdown" onChange={onChange} />);

    const selectedButton = screen.getByRole("radio", { name: "Markdown" });
    expect(selectedButton.className).toContain("bg-accent");
    expect(selectedButton.className).toContain("text-white");
  });

  it("applies gray outline styling to unselected pills", () => {
    const onChange = vi.fn();
    render(<OutputFormatToggle selected="Auto" onChange={onChange} />);

    const unselectedButton = screen.getByRole("radio", { name: "Doc" });
    expect(unselectedButton.className).toContain("border");
    expect(unselectedButton.className).toContain("border-gray-300");
    expect(unselectedButton.className).toContain("text-gray-600");
    expect(unselectedButton.className).toContain("bg-transparent");
  });

  it("calls onChange with the clicked format", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<OutputFormatToggle selected="Auto" onChange={onChange} />);

    await user.click(screen.getByRole("radio", { name: "Deck" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("Deck");
  });

  it("calls onChange when clicking already-selected format", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<OutputFormatToggle selected="Auto" onChange={onChange} />);

    await user.click(screen.getByRole("radio", { name: "Auto" }));
    expect(onChange).toHaveBeenCalledWith("Auto");
  });

  it("has radiogroup role on the container", () => {
    const onChange = vi.fn();
    render(<OutputFormatToggle selected="Auto" onChange={onChange} />);

    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
  });
});
