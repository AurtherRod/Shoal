import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";
import { AppCard } from "@/components/workspace/AppCard";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { apiClient } from "@/lib/apiClient";
import type { AppInstance } from "@/types/api";

/**
 * Arbitrary generator for valid AppInstance status values.
 */
const appStatusArb = fc.constantFrom(
  "running" as const,
  "stopped" as const,
  "error" as const,
  "deploying" as const,
  "removal-pending" as const,
);

/**
 * Arbitrary generator for AppInstance objects.
 */
const appInstanceArb = fc.record({
  id: fc.uuid(),
  workspace_id: fc.uuid(),
  app_name: fc
    .string({ minLength: 1, maxLength: 50 })
    .filter((s) => s.trim().length > 0),
  status: appStatusArb,
  subdomain_url: fc.webUrl(),
  memory_limit_mb: fc.integer({ min: 64, max: 8192 }),
  deployed_at: fc.date().map((d) => d.toISOString()),
  updated_at: fc.date().map((d) => d.toISOString()),
});

/**
 * **Validates: Requirements 6.7**
 *
 * Property 11: Lifecycle action disables buttons during processing
 * While a lifecycle action is in progress, action buttons for that app SHALL be disabled.
 */
describe("Property 11: Lifecycle action disables buttons during processing", () => {
  const noop = () => {};

  it("all action buttons are disabled when isProcessing is true for any app instance", () => {
    fc.assert(
      fc.property(appInstanceArb, (app) => {
        const { container } = render(
          <AppCard
            app={app}
            isProcessing={true}
            onStop={noop}
            onRestart={noop}
            onViewLogs={noop}
            onUninstall={noop}
          />,
        );

        const buttons = container.querySelectorAll("button");
        for (const button of buttons) {
          expect(button.disabled).toBe(true);
        }

        container.remove();
      }),
      { numRuns: 200 },
    );
  });

  it("action buttons are enabled when isProcessing is false for any app instance", () => {
    fc.assert(
      fc.property(appInstanceArb, (app) => {
        const { container } = render(
          <AppCard
            app={app}
            isProcessing={false}
            onStop={noop}
            onRestart={noop}
            onViewLogs={noop}
            onUninstall={noop}
          />,
        );

        const buttons = container.querySelectorAll("button");
        for (const button of buttons) {
          expect(button.disabled).toBe(false);
        }

        container.remove();
      }),
      { numRuns: 200 },
    );
  });

  it("isProcessing controls disabled state consistently for any status", () => {
    fc.assert(
      fc.property(appInstanceArb, fc.boolean(), (app, isProcessing) => {
        const { container } = render(
          <AppCard
            app={app}
            isProcessing={isProcessing}
            onStop={noop}
            onRestart={noop}
            onViewLogs={noop}
            onUninstall={noop}
          />,
        );

        const buttons = container.querySelectorAll("button");
        // All buttons should match the isProcessing state
        for (const button of buttons) {
          expect(button.disabled).toBe(isProcessing);
        }

        container.remove();
      }),
      { numRuns: 300 },
    );
  });
});

/**
 * **Validates: Requirements 6.8**
 *
 * Property 12: Lifecycle failure preserves previous status
 * If a lifecycle action fails, the previous status display SHALL be restored.
 */
describe("Property 12: Lifecycle failure preserves previous status", () => {
  let postSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // Reset the workspace store state before each test
    useWorkspaceStore.setState({
      workspace: {
        id: "ws-1",
        slug: "test-ws",
        db_schema_name: "test_schema",
        created_at: "2024-01-01T00:00:00Z",
      },
      apps: [],
      health: null,
      isLoading: false,
      error: null,
    });

    // Mock apiClient.post to reject immediately (bypassing retry logic)
    postSpy = vi
      .spyOn(apiClient, "post")
      .mockRejectedValue(new Error("Network error"));
  });

  afterEach(() => {
    postSpy.mockRestore();
  });

  it("stopApp rollback: app status reverts to previous on API failure", async () => {
    await fc.assert(
      fc.asyncProperty(
        appInstanceArb.filter((app) => app.status === "running"),
        async (app) => {
          // Set up state with the app
          useWorkspaceStore.setState({
            workspace: {
              id: app.workspace_id,
              slug: "test-ws",
              db_schema_name: "test_schema",
              created_at: "2024-01-01T00:00:00Z",
            },
            apps: [app],
          });

          const previousStatus = app.status;

          // Execute the stop action (which should fail and rollback)
          await useWorkspaceStore.getState().stopApp(app.id);

          // The app status should be rolled back to the previous value
          const currentApps = useWorkspaceStore.getState().apps;
          const updatedApp = currentApps.find((a) => a.id === app.id);
          expect(updatedApp).toBeDefined();
          expect(updatedApp!.status).toBe(previousStatus);
        },
      ),
      { numRuns: 50 },
    );
  });

  it("restartApp rollback: app status reverts to previous on API failure", async () => {
    // Test with both 'running' and 'stopped' statuses (valid for restart)
    const restartableStatusArb = fc.constantFrom(
      "running" as const,
      "stopped" as const,
    );

    await fc.assert(
      fc.asyncProperty(
        appInstanceArb.chain((app) =>
          restartableStatusArb.map((status) => ({ ...app, status })),
        ),
        async (app) => {
          // Set up state with the app
          useWorkspaceStore.setState({
            workspace: {
              id: app.workspace_id,
              slug: "test-ws",
              db_schema_name: "test_schema",
              created_at: "2024-01-01T00:00:00Z",
            },
            apps: [app],
          });

          const previousStatus = app.status;

          // Execute the restart action (which should fail and rollback)
          await useWorkspaceStore.getState().restartApp(app.id);

          // The app status should be rolled back to the previous value
          const currentApps = useWorkspaceStore.getState().apps;
          const updatedApp = currentApps.find((a) => a.id === app.id);
          expect(updatedApp).toBeDefined();
          expect(updatedApp!.status).toBe(previousStatus);
        },
      ),
      { numRuns: 50 },
    );
  });

  it("rollback preserves status for any lifecycle action that fails", async () => {
    const lifecycleActionArb = fc.constantFrom(
      "stop" as const,
      "restart" as const,
    );

    await fc.assert(
      fc.asyncProperty(
        appInstanceArb.filter(
          (app) => app.status === "running" || app.status === "stopped",
        ),
        lifecycleActionArb,
        async (app, action) => {
          // Filter: stop only applies to running apps
          if (action === "stop" && app.status !== "running") return;

          // Set up state with the app
          useWorkspaceStore.setState({
            workspace: {
              id: app.workspace_id,
              slug: "test-ws",
              db_schema_name: "test_schema",
              created_at: "2024-01-01T00:00:00Z",
            },
            apps: [app],
          });

          const previousStatus = app.status;

          // Execute the lifecycle action
          if (action === "stop") {
            await useWorkspaceStore.getState().stopApp(app.id);
          } else {
            await useWorkspaceStore.getState().restartApp(app.id);
          }

          // The app status should be rolled back to the previous value
          const currentApps = useWorkspaceStore.getState().apps;
          const updatedApp = currentApps.find((a) => a.id === app.id);
          expect(updatedApp).toBeDefined();
          expect(updatedApp!.status).toBe(previousStatus);
        },
      ),
      { numRuns: 100 },
    );
  });
});
