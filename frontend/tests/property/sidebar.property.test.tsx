import { describe, it, expect, afterEach, vi } from "vitest";
import * as fc from "fast-check";
import { render, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// Mock stores before importing Sidebar
vi.mock("@/stores/workspaceStore", () => ({
  useWorkspaceStore: () => ({ apps: [] }),
}));

vi.mock("@/stores/uiStore", () => ({
  useUIStore: (selector: (s: unknown) => unknown) => {
    const state = { adminMode: false, setAdminMode: () => {} };
    return selector(state);
  },
}));

vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector: (s: unknown) => unknown) => {
    const state = { user: { id: "1", email: "admin@test.com", role: "admin" } };
    return selector(state);
  },
}));

import { Sidebar } from "@/components/layout/Sidebar";

/**
 * Feature: shoal-ui-overhaul, Property 11: Active navigation link highlighting
 *
 * For any route path that matches a sidebar navigation item's path (using React Router's
 * matching rules), that navigation item SHALL have the active styling class applied,
 * and all non-matching items SHALL NOT have the active styling class.
 *
 * **Validates: Requirements 1.9**
 */

// The known internal sidebar routes that map to NavLink elements
const SIDEBAR_NAV_ROUTES = [
  "/new",
  "/installed",
  "/analytics",
  "/installed/explore",
  "/installed/power",
  "/installed/ai-apps",
  "/installed/shoal-apps",
  "/installed/industry-packs",
  "/settings",
] as const;

// Active class applied by NavLink className callback when isActive is true
const ACTIVE_CLASS = "bg-gray-100";
const ACTIVE_TEXT_CLASS = "text-gray-900";

/**
 * Determines if a NavLink with a given `to` path should be active for the current route,
 * following React Router v6 matching rules:
 * - NavLinks with `end` prop only match exactly (the /new route has end={true})
 * - NavLinks without `end` match if the current path starts with the NavLink's path
 */
function shouldBeActive(linkPath: string, currentRoute: string): boolean {
  // The /new NavLink has end={true} in the Sidebar implementation
  if (linkPath === "/new") {
    return currentRoute === "/new";
  }
  // All other NavLinks use prefix matching (React Router default behavior)
  return currentRoute === linkPath || currentRoute.startsWith(linkPath + "/");
}

describe("Feature: shoal-ui-overhaul, Property 11: Active navigation link highlighting", () => {
  afterEach(() => {
    cleanup();
  });

  it("for any sidebar route, the matching NavLink has active styling applied", () => {
    fc.assert(
      fc.property(fc.constantFrom(...SIDEBAR_NAV_ROUTES), (route) => {
        const { container } = render(
          <MemoryRouter initialEntries={[route]}>
            <Sidebar isOpen={true} onClose={() => {}} />
          </MemoryRouter>,
        );

        // Find all anchor links (NavLink renders as <a>)
        const allLinks = container.querySelectorAll("a");

        // Find the link whose href matches the current route exactly
        const activeLink = Array.from(allLinks).find(
          (link) => link.getAttribute("href") === route,
        );

        // The matching NavLink must exist and have active styling
        expect(activeLink).not.toBeNull();
        const activeClassName = activeLink!.getAttribute("class") ?? "";
        expect(activeClassName).toContain(ACTIVE_CLASS);
        expect(activeClassName).toContain(ACTIVE_TEXT_CLASS);

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it("for any sidebar route, NavLinks that should NOT match do NOT have active styling", () => {
    fc.assert(
      fc.property(fc.constantFrom(...SIDEBAR_NAV_ROUTES), (route) => {
        const { container } = render(
          <MemoryRouter initialEntries={[route]}>
            <Sidebar isOpen={true} onClose={() => {}} />
          </MemoryRouter>,
        );

        // Find all anchor links (NavLink renders as <a>)
        const allLinks = container.querySelectorAll("a");

        // Check links that should NOT be active per React Router matching rules
        Array.from(allLinks).forEach((link) => {
          const href = link.getAttribute("href");
          if (href && !shouldBeActive(href, route)) {
            const className = link.getAttribute("class") ?? "";
            // Non-active links should NOT have the active styling combination
            const hasFullActiveStyle =
              className.includes(ACTIVE_CLASS) &&
              className.includes(ACTIVE_TEXT_CLASS) &&
              !className.includes(`${ACTIVE_CLASS}/`);
            expect(hasFullActiveStyle).toBe(false);
          }
        });

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it("active links match expected set per React Router prefix matching rules", () => {
    fc.assert(
      fc.property(fc.constantFrom(...SIDEBAR_NAV_ROUTES), (route) => {
        const { container } = render(
          <MemoryRouter initialEntries={[route]}>
            <Sidebar isOpen={true} onClose={() => {}} />
          </MemoryRouter>,
        );

        const allLinks = container.querySelectorAll("a");

        // Collect all links with active styling
        const activeLinks = Array.from(allLinks).filter((link) => {
          const className = link.getAttribute("class") ?? "";
          return (
            className.includes(ACTIVE_CLASS) &&
            className.includes(ACTIVE_TEXT_CLASS) &&
            !className.includes(`${ACTIVE_CLASS}/`)
          );
        });

        // At least one link must be active
        expect(activeLinks.length).toBeGreaterThanOrEqual(1);

        // Every active link's href should match the current route per React Router rules
        activeLinks.forEach((link) => {
          const href = link.getAttribute("href")!;
          expect(shouldBeActive(href, route)).toBe(true);
        });

        container.remove();
      }),
      { numRuns: 100 },
    );
  });

  it("external link buttons never have active styling regardless of route", () => {
    fc.assert(
      fc.property(fc.constantFrom(...SIDEBAR_NAV_ROUTES), (route) => {
        const { container } = render(
          <MemoryRouter initialEntries={[route]}>
            <Sidebar isOpen={true} onClose={() => {}} />
          </MemoryRouter>,
        );

        // External links are rendered as buttons, not anchor tags
        const buttons = container.querySelectorAll("button");

        // Filter to external link buttons (OpenCap, Postiz)
        const externalButtons = Array.from(buttons).filter((btn) => {
          const text = btn.textContent ?? "";
          return text.includes("OpenCap") || text.includes("Postiz");
        });

        // External buttons should never have the active text-white class
        externalButtons.forEach((btn) => {
          const className = btn.getAttribute("class") ?? "";
          // External buttons use text-sidebar-text, never the active text-white
          expect(className).not.toMatch(/\btext-white\b/);
        });

        container.remove();
      }),
      { numRuns: 100 },
    );
  });
});
