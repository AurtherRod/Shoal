import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import type { CatalogEntry } from "@/types/api";

/**
 * Helper to render a catalog card matching the CatalogPage's inline card structure.
 * This mirrors the rendering logic in CatalogPage.tsx.
 */
function renderCatalogCard(app: CatalogEntry, availableMemoryMb: number) {
  const insufficientMemory = app.memory_mb > availableMemoryMb;
  return render(
    <Card data-testid="catalog-card" className="flex flex-col justify-between">
      <div className="mb-4">
        <h3 className="text-heading-3 text-content-primary mb-1">
          {app.app_name}
        </h3>
        <p className="text-sm text-content-secondary mb-3">{app.description}</p>
        <span className="inline-block text-xs text-content-muted bg-surface-elevated px-2 py-1 rounded">
          {app.memory_mb} MB
        </span>
      </div>
      <Button
        variant="primary"
        size="sm"
        disabled={insufficientMemory}
        className="w-full"
        title={insufficientMemory ? "Insufficient memory available" : undefined}
      >
        {insufficientMemory ? "Insufficient Memory" : "Deploy"}
      </Button>
    </Card>,
  );
}

/**
 * Arbitrary generator for CatalogEntry objects with constrained but diverse values.
 */
const catalogEntryArb = fc.record({
  app_name: fc
    .string({ minLength: 1, maxLength: 50 })
    .filter((s) => s.trim().length > 0),
  description: fc
    .string({ minLength: 1, maxLength: 100 })
    .filter((s) => s.trim().length > 0),
  memory_mb: fc.integer({ min: 1, max: 16384 }),
  docker_image: fc
    .string({ minLength: 1, maxLength: 100 })
    .filter((s) => s.trim().length > 0),
  image_tag: fc
    .string({ minLength: 1, maxLength: 50 })
    .filter((s) => s.trim().length > 0),
});

/**
 * **Validates: Requirements 4.4**
 *
 * Property 9: Deploy button disabled when memory insufficient
 * For any catalog entry with memory_mb = M and available_memory_mb = A,
 * the deploy button SHALL be disabled iff M > A.
 */
describe("Property 9: Deploy button disabled when memory insufficient", () => {
  it("deploy button is disabled when memory_mb > available_memory_mb", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 16384 }),
        fc.integer({ min: 0, max: 16383 }),
        (memoryMb, availableMemoryMb) => {
          // Ensure M > A
          fc.pre(memoryMb > availableMemoryMb);

          const app: CatalogEntry = {
            app_name: "test-app",
            description: "A test application",
            memory_mb: memoryMb,
            docker_image: "docker.io/test",
            image_tag: "latest",
          };

          const { container } = renderCatalogCard(app, availableMemoryMb);
          const button = container.querySelector("button");

          expect(button).not.toBeNull();
          expect(button!.disabled).toBe(true);
          expect(button!.textContent).toContain("Insufficient Memory");

          container.remove();
        },
      ),
      { numRuns: 200 },
    );
  });

  it("deploy button is enabled when memory_mb <= available_memory_mb", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 16384 }),
        fc.integer({ min: 1, max: 32768 }),
        (memoryMb, availableMemoryMb) => {
          // Ensure M <= A
          fc.pre(memoryMb <= availableMemoryMb);

          const app: CatalogEntry = {
            app_name: "test-app",
            description: "A test application",
            memory_mb: memoryMb,
            docker_image: "docker.io/test",
            image_tag: "latest",
          };

          const { container } = renderCatalogCard(app, availableMemoryMb);
          const button = container.querySelector("button");

          expect(button).not.toBeNull();
          expect(button!.disabled).toBe(false);
          expect(button!.textContent).toContain("Deploy");

          container.remove();
        },
      ),
      { numRuns: 200 },
    );
  });

  it("disabled state is correct for any arbitrary (memory_mb, available_memory_mb) pair", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 16384 }),
        fc.integer({ min: 0, max: 32768 }),
        (memoryMb, availableMemoryMb) => {
          const app: CatalogEntry = {
            app_name: "test-app",
            description: "A test application",
            memory_mb: memoryMb,
            docker_image: "docker.io/test",
            image_tag: "latest",
          };

          const { container } = renderCatalogCard(app, availableMemoryMb);
          const button = container.querySelector("button");

          expect(button).not.toBeNull();

          const shouldBeDisabled = memoryMb > availableMemoryMb;
          expect(button!.disabled).toBe(shouldBeDisabled);

          if (shouldBeDisabled) {
            expect(button!.textContent).toContain("Insufficient Memory");
          } else {
            expect(button!.textContent).toContain("Deploy");
          }

          container.remove();
        },
      ),
      { numRuns: 300 },
    );
  });
});

/**
 * **Validates: Requirements 4.2**
 *
 * Property 8: Catalog card renders all required fields
 * For any catalog entry, the card displays app name, description, and memory_mb.
 */
describe("Property 8: Catalog card renders all required fields", () => {
  it("card displays app_name, description, and memory_mb for any catalog entry", () => {
    fc.assert(
      fc.property(catalogEntryArb, (app) => {
        const availableMemoryMb = app.memory_mb + 100; // ensure enabled so we test rendering

        const { container } = renderCatalogCard(app, availableMemoryMb);

        // App name rendered in heading
        const heading = container.querySelector("h3");
        expect(heading).not.toBeNull();
        expect(heading!.textContent).toBe(app.app_name);

        // Description rendered in paragraph
        const description = container.querySelector("p");
        expect(description).not.toBeNull();
        expect(description!.textContent).toBe(app.description);

        // Memory displayed as "{memory_mb} MB"
        const memorySpan = container.querySelector("span");
        expect(memorySpan).not.toBeNull();
        expect(memorySpan!.textContent).toBe(`${app.memory_mb} MB`);

        container.remove();
      }),
      { numRuns: 200 },
    );
  });

  it("all required fields are visible regardless of available memory", () => {
    fc.assert(
      fc.property(
        catalogEntryArb,
        fc.integer({ min: 0, max: 32768 }),
        (app, availableMemoryMb) => {
          const { container } = renderCatalogCard(app, availableMemoryMb);

          // App name is always rendered
          const heading = container.querySelector("h3");
          expect(heading).not.toBeNull();
          expect(heading!.textContent).toBe(app.app_name);

          // Description is always rendered
          const description = container.querySelector("p");
          expect(description).not.toBeNull();
          expect(description!.textContent).toBe(app.description);

          // Memory is always rendered
          const memorySpan = container.querySelector("span");
          expect(memorySpan).not.toBeNull();
          expect(memorySpan!.textContent).toBe(`${app.memory_mb} MB`);

          container.remove();
        },
      ),
      { numRuns: 200 },
    );
  });
});
