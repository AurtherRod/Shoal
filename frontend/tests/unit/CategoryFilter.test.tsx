import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { CategoryFilter } from "../../src/components/ui/CategoryFilter";

describe("CategoryFilter", () => {
  const defaultCategories = ["Sales", "Marketing", "Analytics"];

  it("renders 'All' as the first pill button", () => {
    render(
      <CategoryFilter
        categories={defaultCategories}
        activeCategory="All"
        onChange={() => {}}
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons[0]).toHaveTextContent("All");
  });

  it("prepends 'All' if not in categories array", () => {
    render(
      <CategoryFilter
        categories={defaultCategories}
        activeCategory="All"
        onChange={() => {}}
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(4); // All + 3 categories
    expect(buttons[0]).toHaveTextContent("All");
    expect(buttons[1]).toHaveTextContent("Sales");
    expect(buttons[2]).toHaveTextContent("Marketing");
    expect(buttons[3]).toHaveTextContent("Analytics");
  });

  it("does not duplicate 'All' if already in categories array", () => {
    render(
      <CategoryFilter
        categories={["All", "Sales", "Marketing"]}
        activeCategory="All"
        onChange={() => {}}
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toHaveTextContent("All");
  });

  it("marks the active category pill as active", () => {
    render(
      <CategoryFilter
        categories={defaultCategories}
        activeCategory="Marketing"
        onChange={() => {}}
      />,
    );
    const marketingBtn = screen.getByRole("button", { name: /marketing/i });
    expect(marketingBtn).toHaveAttribute("aria-pressed", "true");

    const allBtn = screen.getByRole("button", { name: /^all$/i });
    expect(allBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("calls onChange with the clicked category", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(
      <CategoryFilter
        categories={defaultCategories}
        activeCategory="All"
        onChange={handleChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: /sales/i }));
    expect(handleChange).toHaveBeenCalledOnce();
    expect(handleChange).toHaveBeenCalledWith("Sales");
  });

  it("calls onChange with 'All' when All pill is clicked", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(
      <CategoryFilter
        categories={defaultCategories}
        activeCategory="Sales"
        onChange={handleChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: /^all$/i }));
    expect(handleChange).toHaveBeenCalledWith("All");
  });

  it("has horizontal scroll container with correct classes", () => {
    render(
      <CategoryFilter
        categories={defaultCategories}
        activeCategory="All"
        onChange={() => {}}
      />,
    );
    const container = screen.getByRole("tablist");
    expect(container.className).toContain("overflow-x-auto");
    expect(container.className).toContain("gap-2");
    expect(container.className).toContain("snap-x");
    expect(container.className).toContain("snap-mandatory");
  });

  it("wraps each pill in snap-start for scroll snapping", () => {
    render(
      <CategoryFilter
        categories={defaultCategories}
        activeCategory="All"
        onChange={() => {}}
      />,
    );
    const buttons = screen.getAllByRole("button");
    buttons.forEach((button) => {
      const wrapper = button.parentElement;
      expect(wrapper?.className).toContain("snap-start");
    });
  });

  it("renders with an empty categories array (just All)", () => {
    render(
      <CategoryFilter
        categories={[]}
        activeCategory="All"
        onChange={() => {}}
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveTextContent("All");
  });
});
