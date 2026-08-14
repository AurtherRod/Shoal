import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import {
  describe,
  it,
  expect,
  beforeAll,
  afterEach,
  afterAll,
  beforeEach,
} from "vitest";
import { server } from "../mocks/server";
import { mockDeployedApps, mockWorkspace } from "../mocks/handlers";
import { useAuthStore } from "@/stores/authStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";

// Ensure localStorage is available in jsdom environment
if (
  !globalThis.localStorage ||
  typeof globalThis.localStorage.setItem !== "function"
) {
  const store: Record<string, string> = {};
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        Object.keys(store).forEach((k) => delete store[k]);
      },
      get length() {
        return Object.keys(store).length;
      },
      key: (index: number) => Object.keys(store)[index] ?? null,
    },
    writable: true,
    configurable: true,
  });
}

import { Routes, Route, Navigate } from "react-router-dom";
import { ProtectedRoute } from "@/components/guards/ProtectedRoute";
import { NavigationShell } from "@/components/layout/NavigationShell";
import { ToastContainer } from "@/components/feedback/ToastContainer";

// Eagerly import pages for test stability
import LoginPage from "@/pages/auth/LoginPage";
import RegisterPage from "@/pages/auth/RegisterPage";
import NewPage from "@/pages/customer/NewPage";
import InstalledAppsPage from "@/pages/customer/InstalledAppsPage";
import LiteCatalogPage from "@/pages/customer/LiteCatalogPage";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  useAuthStore.setState({ token: null, user: null, isAuthenticated: false });
  useWorkspaceStore.setState({
    workspace: null,
    apps: [],
    health: null,
    isLoading: false,
    error: null,
  });
  useNotificationStore.setState({ toasts: [] });
  localStorage.clear();
});
afterAll(() => server.close());

/**
 * Test app wrapper with routing for integration tests.
 */
function TestApp({ initialRoute = "/login" }: { initialRoute?: string }) {
  return (
    <MemoryRouter initialEntries={[initialRoute]}>
      <Routes>
        <Route path="/" element={<Navigate to="/new" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<NavigationShell />}>
            <Route path="/new" element={<NewPage />} />
            <Route path="/installed" element={<InstalledAppsPage />} />
            <Route path="/installed/explore" element={<LiteCatalogPage />} />
          </Route>
        </Route>
      </Routes>
      <ToastContainer />
    </MemoryRouter>
  );
}

/**
 * Helper to authenticate the test environment.
 */
function authenticateUser() {
  useAuthStore.setState({
    token: "mock-jwt-token-abc123",
    user: { id: "user-1", email: "test@example.com" },
    isAuthenticated: true,
  });
}

// ============================================================================
// Auth Flow
// ============================================================================
describe("Auth Flow: register -> login -> redirect", () => {
  it("should register a new user and update auth state", async () => {
    const user = userEvent.setup();

    render(<TestApp initialRoute="/register" />);

    expect(screen.getByText("Create your account")).toBeInTheDocument();

    const emailInput = screen.getByPlaceholderText("you@example.com");
    await user.type(emailInput, "newuser@example.com");

    const passwordInput = screen.getByPlaceholderText("Minimum 8 characters");
    await user.type(passwordInput, "securepassword123");

    const submitButton = screen.getByRole("button", {
      name: /create account/i,
    });
    await user.click(submitButton);

    // Verify auth store is updated after successful registration
    await waitFor(() => {
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().token).toBe("mock-jwt-token-abc123");
    });
  });

  it("should login an existing user and update auth state", async () => {
    const user = userEvent.setup();

    render(<TestApp initialRoute="/login" />);

    expect(screen.getByText("Sign in to your account")).toBeInTheDocument();

    const emailInput = screen.getByPlaceholderText("you@example.com");
    await user.type(emailInput, "test@example.com");

    const passwordInput = screen.getByPlaceholderText("••••••••");
    await user.type(passwordInput, "password123");

    const submitButton = screen.getByRole("button", { name: /sign in/i });
    await user.click(submitButton);

    await waitFor(() => {
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().user?.email).toBe("test@example.com");
    });
  });

  it("should redirect unauthenticated users to login", () => {
    render(<TestApp initialRoute="/new" />);
    expect(screen.getByText("Sign in to your account")).toBeInTheDocument();
  });
});

// ============================================================================
// Installed Apps Page
// ============================================================================
describe("Installed Apps Page: view apps", () => {
  beforeEach(() => {
    authenticateUser();
    useWorkspaceStore.setState({
      workspace: mockWorkspace,
      apps: [...mockDeployedApps],
    });
  });

  it("should display installed apps page title", async () => {
    render(<TestApp initialRoute="/installed" />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /installed apps/i }),
      ).toBeInTheDocument();
    });
  });

  it("should display app names in cards", async () => {
    render(<TestApp initialRoute="/installed" />);

    await waitFor(() => {
      // Look for app names within the main content area (not sidebar)
      const main = document.querySelector("main");
      expect(main).not.toBeNull();
      expect(main!.textContent).toContain("Chatwoot");
      expect(main!.textContent).toContain("Twenty");
    });
  });

  it("should show empty state when no apps are installed", () => {
    useWorkspaceStore.setState({
      workspace: mockWorkspace,
      apps: [],
    });

    render(<TestApp initialRoute="/installed" />);

    expect(screen.getByText("No apps installed yet")).toBeInTheDocument();
  });

  it("should have an Add apps button", async () => {
    render(<TestApp initialRoute="/installed" />);

    await waitFor(() => {
      expect(screen.getByText("Add apps")).toBeInTheDocument();
    });
  });
});

// ============================================================================
// Lite Catalog Page
// ============================================================================
describe("Lite Catalog: page structure", () => {
  beforeEach(() => {
    authenticateUser();
    useWorkspaceStore.setState({
      workspace: mockWorkspace,
      apps: [],
    });
  });

  it("should display the lite catalog page title", async () => {
    render(<TestApp initialRoute="/installed/explore" />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /lite apps/i }),
      ).toBeInTheDocument();
    });
  });

  it("should have a search input", async () => {
    render(<TestApp initialRoute="/installed/explore" />);

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText("Search Lite weight apps"),
      ).toBeInTheDocument();
    });
  });

  it("should load and display catalog apps", async () => {
    render(<TestApp initialRoute="/installed/explore" />);

    await waitFor(
      () => {
        expect(screen.getByText("Chatwoot")).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  });
});
