import { describe, it, expect, afterEach } from "vitest";
import * as fc from "fast-check";
import { render, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ProtectedRoute } from "@/components/guards/ProtectedRoute";
import { useAuthStore } from "@/stores/authStore";

/**
 * **Validates: Requirements 2.5**
 *
 * Property 3: Route guard enforces authentication
 * For any protected route path, if no JWT token exists in the Auth Store,
 * the system SHALL redirect to the login page without rendering the protected component.
 */
describe("Property 3: Route guard enforces authentication", () => {
  afterEach(() => {
    cleanup();
    // Reset store to default state
    useAuthStore.setState({ token: null, user: null, isAuthenticated: false });
  });

  // Generate arbitrary protected route paths
  const protectedPathArb = fc.constantFrom(
    "/dashboard",
    "/catalog",
    "/workspace",
    "/workspace/apps/some-app",
    "/agent",
    "/admin",
    "/admin/users",
    "/admin/catalog",
    "/admin/resources",
    "/admin/audit",
  );

  it("redirects to /login when user is not authenticated for any protected route", () => {
    fc.assert(
      fc.property(protectedPathArb, (path) => {
        // Set auth store to unauthenticated (no token)
        useAuthStore.setState({
          token: null,
          user: null,
          isAuthenticated: false,
        });

        const { container } = render(
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route
                path="/login"
                element={<div data-testid="login-page">Login</div>}
              />
              <Route element={<ProtectedRoute />}>
                <Route
                  path="*"
                  element={<div data-testid="protected-content">Protected</div>}
                />
              </Route>
            </Routes>
          </MemoryRouter>,
        );

        // Protected content should NOT render
        expect(
          container.querySelector('[data-testid="protected-content"]'),
        ).toBeNull();
        // Login page should render (redirected)
        expect(
          container.querySelector('[data-testid="login-page"]'),
        ).not.toBeNull();

        container.remove();
      }),
      { numRuns: 50 },
    );
  });

  it("renders protected content when user is authenticated for any protected route", () => {
    fc.assert(
      fc.property(protectedPathArb, (path) => {
        // Set auth store to authenticated
        useAuthStore.setState({
          token: "valid-jwt-token",
          user: { id: "1", email: "test@example.com" },
          isAuthenticated: true,
        });

        const { container } = render(
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route
                path="/login"
                element={<div data-testid="login-page">Login</div>}
              />
              <Route element={<ProtectedRoute />}>
                <Route
                  path="*"
                  element={<div data-testid="protected-content">Protected</div>}
                />
              </Route>
            </Routes>
          </MemoryRouter>,
        );

        // Protected content SHOULD render
        expect(
          container.querySelector('[data-testid="protected-content"]'),
        ).not.toBeNull();
        // Login page should NOT render
        expect(
          container.querySelector('[data-testid="login-page"]'),
        ).toBeNull();

        container.remove();
      }),
      { numRuns: 50 },
    );
  });

  it("does not render the protected component at all when unauthenticated", () => {
    fc.assert(
      fc.property(protectedPathArb, (path) => {
        useAuthStore.setState({
          token: null,
          user: null,
          isAuthenticated: false,
        });

        const { container } = render(
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route
                path="/login"
                element={<div data-testid="login-page">Login</div>}
              />
              <Route element={<ProtectedRoute />}>
                <Route
                  path="*"
                  element={
                    <div data-testid="protected-content">
                      Secret Content Here
                    </div>
                  }
                />
              </Route>
            </Routes>
          </MemoryRouter>,
        );

        // Verify no protected content text is rendered anywhere in the DOM
        expect(container.textContent).not.toContain("Secret Content Here");
        // Verify login page text IS rendered
        expect(container.textContent).toContain("Login");

        container.remove();
      }),
      { numRuns: 50 },
    );
  });
});
