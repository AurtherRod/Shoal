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
import { http, HttpResponse } from "msw";
import { server } from "../mocks/server";
import {
  mockCatalogApps,
  mockDeployedApps,
  mockWorkspace,
  mockLogs,
} from "../mocks/handlers";
import { useAuthStore } from "@/stores/authStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";

import { Routes, Route, Navigate } from "react-router-dom";
import { ProtectedRoute } from "@/components/guards/ProtectedRoute";
import { NavigationShell } from "@/components/layout/NavigationShell";
import { ToastContainer } from "@/components/feedback/ToastContainer";

// Eagerly import pages for test stability
import LoginPage from "@/pages/auth/LoginPage";
import RegisterPage from "@/pages/auth/RegisterPage";
import CatalogPage from "@/pages/customer/CatalogPage";
import WorkspacePage from "@/pages/customer/WorkspacePage";
import DashboardPage from "@/pages/customer/DashboardPage";
import AppDetailPage from "@/pages/customer/AppDetailPage";

beforeAll(() => server.listen({ onUnhandledRequest: "warn" }));
afterEach(() => {
  server.resetHandlers();
  // Reset all stores between tests
  useAuthStore.setState({ token: null, user: null, isAuthenticated: false });
  useWorkspaceStore.setState({
    workspace: null,
    apps: [],
    health: null,
    isLoading: false,
    error: null,
  });
  useNotificationStore.setState({ toasts: [] });
});
afterAll(() => server.close());

/**
 * Test app wrapper with routing for integration tests.
 */
function TestApp({ initialRoute = "/login" }: { initialRoute?: string }) {
  return (
    <MemoryRouter initialEntries={[initialRoute]}>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<NavigationShell />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/workspace" element={<WorkspacePage />} />
            <Route path="/workspace/apps/:appId" element={<AppDetailPage />} />
          </Route>
        </Route>
      </Routes>
      <ToastContainer />
    </MemoryRouter>
  );
}

/**
 * Helper to authenticate the test environment by setting auth store state directly.
 */
function authenticateUser() {
  useAuthStore.setState({
    token: "mock-jwt-token-abc123",
    user: { id: "user-1", email: "test@example.com" },
    isAuthenticated: true,
  });
}

// ============================================================================
// Auth Flow: register -> login -> redirect to dashboard
// Validates: Requirements 2.1, 2.2
// ============================================================================
describe("Auth Flow: register -> login -> redirect", () => {
  it("should register a new user and redirect to dashboard", async () => {
    const user = userEvent.setup();

    render(<TestApp initialRoute="/register" />);

    // Verify register page renders
    expect(screen.getByText("Create your account")).toBeInTheDocument();

    // Fill in email
    const emailInput = screen.getByPlaceholderText("you@example.com");
    await user.type(emailInput, "newuser@example.com");

    // Fill in password
    const passwordInput = screen.getByPlaceholderText("Minimum 8 characters");
    await user.type(passwordInput, "securepassword123");

    // Submit form
    const submitButton = screen.getByRole("button", {
      name: /create account/i,
    });
    await user.click(submitButton);

    // Verify auth store is updated after successful registration
    await waitFor(() => {
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().token).toBe("mock-jwt-token-abc123");
    });

    // Dashboard page heading should render (using heading role to be specific)
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /dashboard/i }),
      ).toBeInTheDocument();
    });
  });

  it("should login an existing user and redirect to dashboard", async () => {
    const user = userEvent.setup();

    render(<TestApp initialRoute="/login" />);

    // Verify login page renders
    expect(screen.getByText("Sign in to your account")).toBeInTheDocument();

    // Fill in email
    const emailInput = screen.getByPlaceholderText("you@example.com");
    await user.type(emailInput, "test@example.com");

    // Fill in password
    const passwordInput = screen.getByPlaceholderText("••••••••");
    await user.type(passwordInput, "password123");

    // Submit form
    const submitButton = screen.getByRole("button", { name: /sign in/i });
    await user.click(submitButton);

    // Verify auth state is updated
    await waitFor(() => {
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().user?.email).toBe("test@example.com");
    });

    // Verify redirect to dashboard (using heading role)
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /dashboard/i }),
      ).toBeInTheDocument();
    });
  });

  it("should redirect unauthenticated users to login", () => {
    render(<TestApp initialRoute="/dashboard" />);

    // Should redirect to login page since user is not authenticated
    expect(screen.getByText("Sign in to your account")).toBeInTheDocument();
  });
});

// ============================================================================
// Deployment Flow: browse catalog -> deploy -> workspace update
// Validates: Requirements 5.1, 5.4
// ============================================================================
describe("Deployment Flow: browse catalog -> deploy -> success", () => {
  beforeEach(() => {
    authenticateUser();
    // Set up workspace state so deploy can work
    useWorkspaceStore.setState({
      workspace: mockWorkspace,
      apps: [],
    });
  });

  it("should display catalog cards and deploy an app", async () => {
    const user = userEvent.setup();

    render(<TestApp initialRoute="/catalog" />);

    // Wait for catalog to load
    await waitFor(() => {
      expect(screen.getByText("Chatwoot")).toBeInTheDocument();
      expect(screen.getByText("Twenty")).toBeInTheDocument();
    });

    // Verify catalog card content
    expect(screen.getByText("Customer support tool")).toBeInTheDocument();
    expect(screen.getByText("CRM platform")).toBeInTheDocument();

    // Click deploy on Chatwoot (first deploy button)
    const deployButtons = screen.getAllByRole("button", { name: /^deploy$/i });
    await user.click(deployButtons[0]);

    // Verify confirmation dialog appears with app name
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByText(/Deploy Chatwoot/i)).toBeInTheDocument();
    });

    // Confirm deployment (find the confirm button within the dialog)
    const dialog = screen.getByRole("dialog");
    const dialogButtons = Array.from(dialog.querySelectorAll("button"));
    const confirmBtn = dialogButtons.find(
      (btn) => btn.textContent?.trim() === "Deploy",
    );
    expect(confirmBtn).toBeTruthy();
    await user.click(confirmBtn!);

    // Verify success toast appears
    await waitFor(() => {
      const toasts = useNotificationStore.getState().toasts;
      expect(
        toasts.some(
          (t) => t.type === "success" && t.message.includes("Chatwoot"),
        ),
      ).toBe(true);
    });
  });

  it("should disable deploy button when memory is insufficient", async () => {
    // Override catalog handler to return low available memory
    server.use(
      http.get("/api/catalog", () => {
        return HttpResponse.json({
          apps: mockCatalogApps,
          available_memory_mb: 100, // Less than both apps need
        });
      }),
    );

    render(<TestApp initialRoute="/catalog" />);

    // Wait for catalog to load
    await waitFor(() => {
      expect(screen.getByText("Chatwoot")).toBeInTheDocument();
    });

    // All deploy buttons should be disabled (100MB < 256MB and 100MB < 512MB)
    const deployButtons = screen.getAllByRole("button", {
      name: /insufficient memory/i,
    });
    deployButtons.forEach((btn) => {
      expect(btn).toBeDisabled();
    });
  });
});

// ============================================================================
// Lifecycle Flow: stop app -> restart -> view logs
// Validates: Requirements 6.2, 6.3, 6.5
// ============================================================================
describe("Lifecycle Flow: stop -> restart -> view logs", () => {
  beforeEach(() => {
    authenticateUser();
    useWorkspaceStore.setState({
      workspace: mockWorkspace,
      apps: [...mockDeployedApps],
    });
  });

  it("should display app cards with status and perform stop action", async () => {
    const user = userEvent.setup();

    render(<TestApp initialRoute="/workspace" />);

    // Verify app cards render with status
    await waitFor(() => {
      expect(screen.getByText("Chatwoot")).toBeInTheDocument();
      expect(screen.getByText("Twenty")).toBeInTheDocument();
    });

    // Verify subdomain URLs are displayed
    expect(
      screen.getByText("https://chatwoot.my-workspace.shoalai.cloud"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("https://twenty.my-workspace.shoalai.cloud"),
    ).toBeInTheDocument();

    // Click stop on Chatwoot
    const stopButton = screen.getByRole("button", { name: /stop chatwoot/i });
    await user.click(stopButton);

    // After optimistic update, the app status should change to stopped
    await waitFor(() => {
      const apps = useWorkspaceStore.getState().apps;
      const chatwoot = apps.find((a) => a.id === "app-1");
      expect(chatwoot?.status).toBe("stopped");
    });
  });

  it("should restart a stopped app", async () => {
    const user = userEvent.setup();

    // Set up Chatwoot as stopped
    useWorkspaceStore.setState({
      workspace: mockWorkspace,
      apps: [
        { ...mockDeployedApps[0], status: "stopped" as const },
        mockDeployedApps[1],
      ],
    });

    render(<TestApp initialRoute="/workspace" />);

    // Wait for app cards to render
    await waitFor(() => {
      expect(screen.getByText("Chatwoot")).toBeInTheDocument();
    });

    // Click restart on Chatwoot
    const restartButton = screen.getByRole("button", {
      name: /restart chatwoot/i,
    });
    await user.click(restartButton);

    // After optimistic update, the app status should change to running
    await waitFor(() => {
      const apps = useWorkspaceStore.getState().apps;
      const chatwoot = apps.find((a) => a.id === "app-1");
      expect(chatwoot?.status).toBe("running");
    });
  });

  it("should navigate to logs view and display log output", async () => {
    const user = userEvent.setup();

    render(<TestApp initialRoute="/workspace" />);

    // Wait for app cards
    await waitFor(() => {
      expect(screen.getByText("Chatwoot")).toBeInTheDocument();
    });

    // Click "View Logs" on Chatwoot
    const viewLogsButton = screen.getByRole("button", {
      name: /view logs for chatwoot/i,
    });
    await user.click(viewLogsButton);

    // Should navigate to app detail page and display logs
    await waitFor(() => {
      expect(screen.getByText(/Logs — Chatwoot/i)).toBeInTheDocument();
    });

    // Verify log content renders
    await waitFor(() => {
      expect(
        screen.getByText(/Server started on port 3000/),
      ).toBeInTheDocument();
    });
  });

  it("should rollback status on stop failure", async () => {
    const user = userEvent.setup();

    // Override stop handler to return a 4xx error (non-retriable, so it fails fast)
    server.use(
      http.post("/api/workspaces/:wsId/apps/:appId/stop", () => {
        return HttpResponse.json(
          {
            error: {
              code: "STOP_FAILED",
              message: "Failed to stop app",
              details: {},
            },
          },
          { status: 422 },
        );
      }),
    );

    render(<TestApp initialRoute="/workspace" />);

    await waitFor(() => {
      expect(screen.getByText("Chatwoot")).toBeInTheDocument();
    });

    // Click stop
    const stopButton = screen.getByRole("button", { name: /stop chatwoot/i });
    await user.click(stopButton);

    // After failure, status should be rolled back to running
    await waitFor(
      () => {
        const apps = useWorkspaceStore.getState().apps;
        const chatwoot = apps.find((a) => a.id === "app-1");
        expect(chatwoot?.status).toBe("running");
      },
      { timeout: 3000 },
    );

    // Error toast should be displayed
    await waitFor(() => {
      const toasts = useNotificationStore.getState().toasts;
      expect(toasts.some((t) => t.type === "error")).toBe(true);
    });
  });
});
