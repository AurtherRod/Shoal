import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";
import { Badge } from "@/components/ui/Badge";

/**
 * Feature: shoal-ui-overhaul, Property 10: Count badge rendering
 *
 * For any non-negative integer count value, the Badge component with variant "count"
 * SHALL render the exact numeric value as text content. When count is 0, no badge
 * element SHALL be rendered.
 *
 * Validates: Requirements 1.4, 20.1
 */
describe("Feature: shoal-ui-overhaul, Property 10: Count badge rendering", () => {
  it("when count is 0, no badge element is rendered", () => {
    fc.assert(
      fc.property(fc.constant(0), (count) => {
        const { container } = render(<Badge variant="count" value={count} />);

        // Badge should render nothing (null) when count is 0
        expect(container.innerHTML).toBe("");

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it("for any positive integer count, renders the exact numeric value as text content", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10000 }), (count) => {
        const { container } = render(<Badge variant="count" value={count} />);

        // Badge should render a span with the number as text
        const badge = container.querySelector("span");
        expect(badge).not.toBeNull();
        expect(badge!.textContent).toBe(String(count));

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it("for any non-negative integer count, either renders nothing (0) or renders the number (>0)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10000 }), (count) => {
        const { container } = render(<Badge variant="count" value={count} />);

        if (count === 0) {
          // No element should be rendered
          expect(container.innerHTML).toBe("");
        } else {
          // Should render a span with the exact numeric value
          const badge = container.querySelector("span");
          expect(badge).not.toBeNull();
          expect(badge!.textContent).toBe(String(count));
        }

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it("rendered badge has rounded-full pill styling", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10000 }), (count) => {
        const { container } = render(<Badge variant="count" value={count} />);

        const badge = container.querySelector("span");
        expect(badge).not.toBeNull();

        const className = badge!.getAttribute("class") ?? "";
        expect(className).toContain("rounded-full");
        expect(className).toContain("text-xs");

        container.remove();
      }),
      { numRuns: 100 },
    );
  });
});
