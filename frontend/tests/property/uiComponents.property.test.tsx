import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { render, screen } from "@testing-library/react";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { StatusBadge, type AppStatus } from "@/components/ui/Badge";

/**
 * **Validates: Requirements 12.2**
 *
 * Property 19: Memory utilization percentage calculation
 * For any pair (used, total) where both are non-negative and total > 0,
 * percentage equals Math.round(used / total * 100).
 */
describe("Property 19: Memory utilization percentage calculation", () => {
  it("aria-valuenow matches Math.round(used / total * 100) for any valid (used, total) pair", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 1, max: 100_000 }),
        (used, total) => {
          const { container } = render(
            <ProgressBar used={used} total={total} />,
          );

          const progressbar = container.querySelector('[role="progressbar"]');
          expect(progressbar).not.toBeNull();

          const ariaValueNow = Number(
            progressbar!.getAttribute("aria-valuenow"),
          );
          const expectedPercentage = Math.round((used / total) * 100);

          expect(ariaValueNow).toBe(expectedPercentage);

          // Cleanup
          container.remove();
        },
      ),
      { numRuns: 200 },
    );
  });

  it("percentage is 0 when used is 0", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000 }), (total) => {
        const { container } = render(<ProgressBar used={0} total={total} />);

        const progressbar = container.querySelector('[role="progressbar"]');
        const ariaValueNow = Number(progressbar!.getAttribute("aria-valuenow"));

        expect(ariaValueNow).toBe(0);

        container.remove();
      }),
      { numRuns: 50 },
    );
  });

  it("percentage is 100 when used equals total", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000 }), (value) => {
        const { container } = render(
          <ProgressBar used={value} total={value} />,
        );

        const progressbar = container.querySelector('[role="progressbar"]');
        const ariaValueNow = Number(progressbar!.getAttribute("aria-valuenow"));

        expect(ariaValueNow).toBe(100);

        container.remove();
      }),
      { numRuns: 50 },
    );
  });

  it("percentage can exceed 100 when used > total (used at least double)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50_000 }),
        fc.integer({ min: 2, max: 10 }),
        (total, multiplier) => {
          const used = total * multiplier;
          const { container } = render(
            <ProgressBar used={used} total={total} />,
          );

          const progressbar = container.querySelector('[role="progressbar"]');
          const ariaValueNow = Number(
            progressbar!.getAttribute("aria-valuenow"),
          );
          const expectedPercentage = Math.round((used / total) * 100);

          expect(ariaValueNow).toBe(expectedPercentage);
          expect(ariaValueNow).toBeGreaterThanOrEqual(200);

          container.remove();
        },
      ),
      { numRuns: 50 },
    );
  });

  it("percentage is 0 when total is 0 (guard against division by zero)", () => {
    const { container } = render(<ProgressBar used={50} total={0} />);

    const progressbar = container.querySelector('[role="progressbar"]');
    const ariaValueNow = Number(progressbar!.getAttribute("aria-valuenow"));

    expect(ariaValueNow).toBe(0);

    container.remove();
  });
});

/**
 * **Validates: Requirements 6.1**
 *
 * Property 10: App instance card renders all required fields with correct status
 * For any valid status, the StatusBadge renders with the correct color mapping and label.
 */
describe("Property 10: StatusBadge renders with correct color mapping and label", () => {
  const validStatuses: AppStatus[] = [
    "running",
    "stopped",
    "error",
    "deploying",
    "removal-pending",
  ];

  const expectedLabels: Record<AppStatus, string> = {
    running: "Running",
    stopped: "Stopped",
    error: "Error",
    deploying: "Deploying",
    "removal-pending": "Removal Pending",
  };

  const expectedClassSubstrings: Record<AppStatus, string> = {
    running: "text-status-success",
    stopped: "text-status-warning",
    error: "text-status-error",
    deploying: "text-status-info",
    "removal-pending": "text-content-muted",
  };

  it("for any valid status, renders the correct label text", () => {
    fc.assert(
      fc.property(fc.constantFrom(...validStatuses), (status) => {
        const { container } = render(<StatusBadge status={status} />);

        const badge = container.querySelector('[role="status"]');
        expect(badge).not.toBeNull();

        // Check the text content includes the expected label
        expect(badge!.textContent).toContain(expectedLabels[status]);

        container.remove();
      }),
      { numRuns: 50 },
    );
  });

  it('for any valid status, the badge has role="status"', () => {
    fc.assert(
      fc.property(fc.constantFrom(...validStatuses), (status) => {
        const { container } = render(<StatusBadge status={status} />);

        const badge = container.querySelector('[role="status"]');
        expect(badge).not.toBeNull();

        container.remove();
      }),
      { numRuns: 50 },
    );
  });

  it("for any valid status, the badge has the correct color class", () => {
    fc.assert(
      fc.property(fc.constantFrom(...validStatuses), (status) => {
        const { container } = render(<StatusBadge status={status} />);

        const badge = container.querySelector('[role="status"]');
        expect(badge).not.toBeNull();

        const className = badge!.getAttribute("class") ?? "";
        expect(className).toContain(expectedClassSubstrings[status]);

        container.remove();
      }),
      { numRuns: 50 },
    );
  });

  it("for any valid status, the badge includes a dot indicator (aria-hidden span)", () => {
    fc.assert(
      fc.property(fc.constantFrom(...validStatuses), (status) => {
        const { container } = render(<StatusBadge status={status} />);

        const badge = container.querySelector('[role="status"]');
        const dot = badge!.querySelector('[aria-hidden="true"]');
        expect(dot).not.toBeNull();

        container.remove();
      }),
      { numRuns: 50 },
    );
  });

  it("for any valid status, the badge has an aria-label with the status label", () => {
    fc.assert(
      fc.property(fc.constantFrom(...validStatuses), (status) => {
        const { container } = render(<StatusBadge status={status} />);

        const badge = container.querySelector('[role="status"]');
        const ariaLabel = badge!.getAttribute("aria-label");

        expect(ariaLabel).toBe(`Status: ${expectedLabels[status]}`);

        container.remove();
      }),
      { numRuns: 50 },
    );
  });
});
