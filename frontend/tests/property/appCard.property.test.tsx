import { describe, it, expect, vi } from "vitest";
import * as fc from "fast-check";
import { render, screen } from "@testing-library/react";
import { AppCard } from "@/components/ui/AppCard";

/**
 * Feature: shoal-ui-overhaul, Property 5: App status determines card visual variant
 *
 * For any AppInstance, the rendered AppCard SHALL display:
 * - a "LIVE" green badge and "Open" button when status is "running"
 * - a "Failed" red badge, error message section, and "Retry" button when status is "failed"
 * - a "Configuring" amber badge, progress bar, and disabled button when status is "deploying"
 * - a "Deploy" button and "Details" text when status is "available"
 * - a "✓ Installed" text and "Open" button when status is "installed"
 * - a "SOON" badge when status is "coming-soon"
 *
 * The mapping is exhaustive over all status values.
 *
 * Validates: Requirements 6.6, 6.7, 6.8
 */

// --- Generators ---

const appNameArb = fc
  .string({ minLength: 1, maxLength: 50 })
  .filter((s) => s.trim().length > 0);
const appIconArb = fc.constantFrom(
  "https://example.com/icon1.png",
  "https://example.com/icon2.png",
  "/icons/app.svg",
  "",
);
const appDescriptionArb = fc.string({ minLength: 0, maxLength: 200 });
const appCategoryArb = fc.constantFrom(
  "Sales",
  "Marketing",
  "Analytics",
  "Productivity",
  "Communication",
  "Support",
  "Finance",
);
const appTierArb = fc.constantFrom(
  "lite" as const,
  "medium" as const,
  "ai-studio" as const,
);

const appArb = fc.record({
  name: appNameArb,
  icon: appIconArb,
  description: appDescriptionArb,
  category: appCategoryArb,
  tier: appTierArb,
});

const statusArb = fc.constantFrom(
  "running" as const,
  "failed" as const,
  "deploying" as const,
  "available" as const,
  "installed" as const,
  "coming-soon" as const,
);

const progressArb = fc.integer({ min: 0, max: 100 });
const errorMessageArb = fc
  .string({ minLength: 1, maxLength: 100 })
  .filter((s) => s.trim().length > 0);

describe("Feature: shoal-ui-overhaul, Property 5: App status determines card visual variant", () => {
  it('running status displays "LIVE" badge and "Open" button', () => {
    fc.assert(
      fc.property(appArb, (app) => {
        const onOpen = vi.fn();
        const { container } = render(
          <AppCard app={app} status="running" onOpen={onOpen} />,
        );

        // Should display LIVE badge text
        const liveText = container.querySelector("span");
        const allText = container.textContent ?? "";
        expect(allText).toContain("LIVE");

        // Should have an "Open" button
        const openButton = container.querySelector("button");
        const buttons = container.querySelectorAll("button");
        const openBtn = Array.from(buttons).find(
          (btn) => btn.textContent?.trim() === "Open",
        );
        expect(openBtn).toBeDefined();

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it('failed status displays "Failed" badge and "Retry" button', () => {
    fc.assert(
      fc.property(appArb, errorMessageArb, (app, errorMsg) => {
        const onRetry = vi.fn();
        const { container } = render(
          <AppCard
            app={app}
            status="failed"
            errorMessage={errorMsg}
            onRetry={onRetry}
          />,
        );

        const allText = container.textContent ?? "";

        // Should display "Failed" badge text
        expect(allText).toContain("Failed");

        // Should display the error message
        expect(allText).toContain(errorMsg);

        // Should have a "Retry" button
        const buttons = container.querySelectorAll("button");
        const retryBtn = Array.from(buttons).find(
          (btn) => btn.textContent?.trim() === "Retry",
        );
        expect(retryBtn).toBeDefined();

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it('deploying status displays "Configuring" badge, progress bar, and disabled button', () => {
    fc.assert(
      fc.property(appArb, progressArb, (app, progress) => {
        const { container } = render(
          <AppCard app={app} status="deploying" progress={progress} />,
        );

        const allText = container.textContent ?? "";

        // Should display "Configuring" badge text
        expect(allText).toContain("Configuring");

        // Should have a progress bar (role="progressbar")
        const progressBar = container.querySelector('[role="progressbar"]');
        expect(progressBar).not.toBeNull();

        // Should have a disabled "Deploying..." button
        const buttons = container.querySelectorAll("button");
        const deployingBtn = Array.from(buttons).find(
          (btn) => btn.textContent?.trim() === "Deploying...",
        );
        expect(deployingBtn).toBeDefined();
        expect(deployingBtn!.disabled).toBe(true);

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it('available status displays "Deploy" button and "Details" text', () => {
    fc.assert(
      fc.property(appArb, (app) => {
        const onDeploy = vi.fn();
        const { container } = render(
          <AppCard app={app} status="available" onDeploy={onDeploy} />,
        );

        const allText = container.textContent ?? "";

        // Should have a "Deploy" button
        const buttons = container.querySelectorAll("button");
        const deployBtn = Array.from(buttons).find(
          (btn) => btn.textContent?.trim() === "Deploy",
        );
        expect(deployBtn).toBeDefined();

        // Should display "Details" text
        expect(allText).toContain("Details");

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it('installed status displays "✓ Installed" text and "Open" button', () => {
    fc.assert(
      fc.property(appArb, (app) => {
        const onOpen = vi.fn();
        const { container } = render(
          <AppCard app={app} status="installed" onOpen={onOpen} />,
        );

        const allText = container.textContent ?? "";

        // Should display "✓ Installed" text
        expect(allText).toContain("✓ Installed");

        // Should have an "Open" button
        const buttons = container.querySelectorAll("button");
        const openBtn = Array.from(buttons).find(
          (btn) => btn.textContent?.trim() === "Open",
        );
        expect(openBtn).toBeDefined();

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it('coming-soon status displays "SOON" badge', () => {
    fc.assert(
      fc.property(appArb, (app) => {
        const { container } = render(
          <AppCard app={app} status="coming-soon" />,
        );

        const allText = container.textContent ?? "";

        // Should display "SOON" badge text
        expect(allText).toContain("SOON");

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it("status-to-visual mapping is exhaustive over all status values", () => {
    const allStatuses = [
      "running",
      "failed",
      "deploying",
      "available",
      "installed",
      "coming-soon",
    ] as const;

    fc.assert(
      fc.property(
        appArb,
        statusArb,
        progressArb,
        errorMessageArb,
        (app, status, progress, errorMsg) => {
          const onOpen = vi.fn();
          const onRetry = vi.fn();
          const onDeploy = vi.fn();

          const { container } = render(
            <AppCard
              app={app}
              status={status}
              progress={progress}
              errorMessage={errorMsg}
              onOpen={onOpen}
              onRetry={onRetry}
              onDeploy={onDeploy}
            />,
          );

          const allText = container.textContent ?? "";
          const buttons = container.querySelectorAll("button");
          const buttonTexts = Array.from(buttons).map((btn) =>
            btn.textContent?.trim(),
          );

          switch (status) {
            case "running":
              expect(allText).toContain("LIVE");
              expect(buttonTexts).toContain("Open");
              break;
            case "failed":
              expect(allText).toContain("Failed");
              expect(buttonTexts).toContain("Retry");
              break;
            case "deploying":
              expect(allText).toContain("Configuring");
              expect(
                container.querySelector('[role="progressbar"]'),
              ).not.toBeNull();
              expect(buttonTexts).toContain("Deploying...");
              break;
            case "available":
              expect(buttonTexts).toContain("Deploy");
              expect(allText).toContain("Details");
              break;
            case "installed":
              expect(allText).toContain("✓ Installed");
              expect(buttonTexts).toContain("Open");
              break;
            case "coming-soon":
              expect(allText).toContain("SOON");
              break;
            default: {
              // Exhaustive check - if we reach here, we missed a status
              const _exhaustive: never = status;
              throw new Error(`Unhandled status: ${_exhaustive}`);
            }
          }

          container.remove();
        },
      ),
      { numRuns: 100 },
    );
  });
});
