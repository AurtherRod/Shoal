import { useState, useEffect, useCallback } from "react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { apiClient } from "@/lib/apiClient";
import { API, CONFIG } from "@/lib/constants";
import type { HealthResponse } from "@/types/api";

// --- Types for resource monitoring data ---

interface WorkspaceResource {
  workspace_slug: string;
  owner_email: string;
  app_count: number;
  total_memory_mb: number;
  status: string;
  apps: WorkspaceAppResource[];
}

interface WorkspaceAppResource {
  app_name: string;
  memory_mb: number;
  status: string;
  uptime: string;
}

interface WorkspaceResourcesResponse {
  workspaces: WorkspaceResource[];
  total: number;
  page: number;
  limit: number;
}

export default function ResourcesPage() {
  const [workspaces, setWorkspaces] = useState<WorkspaceResource[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Platform memory from health endpoint
  const [health, setHealth] = useState<HealthResponse | null>(null);

  // Expanded row
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);

  const pageSize = CONFIG.ADMIN_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Fetch platform health for memory utilization bar
      const healthData = await apiClient.get<HealthResponse>(API.HEALTH);
      setHealth(healthData);

      // TODO: Replace with actual admin endpoint when available
      // Fetch workspace resources (paginated)
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
      });
      const data = await apiClient.get<WorkspaceResourcesResponse>(
        `/api/admin/workspaces?${params.toString()}`,
      );
      setWorkspaces(data.workspaces);
      setTotal(data.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load resource data",
      );
    } finally {
      setIsLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleRowClick = (slug: string) => {
    setExpandedSlug((prev) => (prev === slug ? null : slug));
  };

  // Compute memory utilization values from health data
  const memory = health?.memory;
  const usedMemory = memory
    ? memory.infrastructure_reserved_mb + memory.total_allocated_to_apps_mb
    : 0;
  const totalMemory = memory
    ? memory.infrastructure_reserved_mb +
      memory.total_allocated_to_apps_mb +
      memory.available_capacity_mb
    : 0;

  return (
    <div className="space-y-6">
      <h1 className="text-heading-1 text-content-primary">
        Resource Monitoring
      </h1>

      {/* Platform Memory Utilization */}
      {health && (
        <Card>
          <CardHeader
            title="Platform Memory Utilization"
            subtitle="Total memory usage across all workspaces"
          />
          <ProgressBar used={usedMemory} total={totalMemory} />
          <div className="grid gap-4 sm:grid-cols-3 mt-4">
            <MetricItem label="Used" value={`${usedMemory} MB`} />
            <MetricItem
              label="Available"
              value={`${memory?.available_capacity_mb ?? 0} MB`}
            />
            <MetricItem
              label="Utilization"
              value={`${totalMemory > 0 ? Math.round((usedMemory / totalMemory) * 100) : 0}%`}
            />
          </div>
        </Card>
      )}

      {/* Loading */}
      {isLoading && <LoadingState variant="spinner" />}

      {/* Error */}
      {!isLoading && error && (
        <ErrorState message={error} onRetry={fetchData} />
      )}

      {/* Workspaces resource table */}
      {!isLoading && !error && (
        <Card className="overflow-hidden p-0">
          <div className="p-6 pb-0">
            <CardHeader
              title="Workspace Resources"
              subtitle={`${total} workspace${total !== 1 ? "s" : ""} total`}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm" role="table">
              <thead>
                <tr className="border-b border-border bg-surface-elevated/50">
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Workspace Slug
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Owner Email
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Apps
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Memory (MB)
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {workspaces.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-12 text-center text-content-muted"
                    >
                      No workspaces found.
                    </td>
                  </tr>
                ) : (
                  workspaces.map((workspace) => (
                    <WorkspaceRow
                      key={workspace.workspace_slug}
                      workspace={workspace}
                      isExpanded={expandedSlug === workspace.workspace_slug}
                      onRowClick={handleRowClick}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-border">
            <p className="text-sm text-content-secondary">
              Showing {total === 0 ? 0 : (page - 1) * pageSize + 1}–
              {Math.min(page * pageSize, total)} of {total} workspaces
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Previous page"
              >
                Previous
              </Button>
              <span className="text-sm text-content-secondary px-2">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

// --- Sub-components ---

interface MetricItemProps {
  label: string;
  value: string;
}

function MetricItem({ label, value }: MetricItemProps) {
  return (
    <div className="p-3 rounded-lg bg-surface-elevated/50">
      <p className="text-xs text-content-muted mb-1">{label}</p>
      <p className="text-lg font-semibold text-content-primary">{value}</p>
    </div>
  );
}

// --- WorkspaceRow ---

interface WorkspaceRowProps {
  workspace: WorkspaceResource;
  isExpanded: boolean;
  onRowClick: (slug: string) => void;
}

function WorkspaceRow({
  workspace,
  isExpanded,
  onRowClick,
}: WorkspaceRowProps) {
  return (
    <>
      <tr
        className="border-b border-border hover:bg-surface-elevated/30 cursor-pointer transition-colors"
        onClick={() => onRowClick(workspace.workspace_slug)}
        aria-expanded={isExpanded}
        role="row"
      >
        <td className="px-6 py-4 text-content-primary font-medium">
          {workspace.workspace_slug}
        </td>
        <td className="px-6 py-4 text-content-secondary">
          {workspace.owner_email}
        </td>
        <td className="px-6 py-4 text-content-secondary">
          {workspace.app_count}
        </td>
        <td className="px-6 py-4 text-content-secondary">
          {workspace.total_memory_mb}
        </td>
        <td className="px-6 py-4">
          <WorkspaceStatusBadge status={workspace.status} />
        </td>
      </tr>

      {/* Expanded details row */}
      {isExpanded && (
        <tr className="bg-surface-elevated/20" role="row">
          <td colSpan={5} className="px-6 py-4">
            <ExpandedWorkspaceDetails apps={workspace.apps} />
          </td>
        </tr>
      )}
    </>
  );
}

// --- ExpandedWorkspaceDetails ---

interface ExpandedWorkspaceDetailsProps {
  apps: WorkspaceAppResource[];
}

function ExpandedWorkspaceDetails({ apps }: ExpandedWorkspaceDetailsProps) {
  if (apps.length === 0) {
    return (
      <p className="text-sm text-content-muted py-2">
        No apps deployed in this workspace.
      </p>
    );
  }

  return (
    <div>
      <p className="text-xs font-medium text-content-muted uppercase tracking-wide mb-2">
        App Resource Breakdown
      </p>
      <div className="rounded-lg border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-surface-elevated/50 border-b border-border">
              <th className="text-left px-4 py-2 font-medium text-content-secondary">
                Name
              </th>
              <th className="text-left px-4 py-2 font-medium text-content-secondary">
                Memory (MB)
              </th>
              <th className="text-left px-4 py-2 font-medium text-content-secondary">
                Status
              </th>
              <th className="text-left px-4 py-2 font-medium text-content-secondary">
                Uptime
              </th>
            </tr>
          </thead>
          <tbody>
            {apps.map((app) => (
              <tr
                key={app.app_name}
                className="border-b border-border last:border-0"
              >
                <td className="px-4 py-2 text-content-primary">
                  {app.app_name}
                </td>
                <td className="px-4 py-2 text-content-secondary">
                  {app.memory_mb}
                </td>
                <td className="px-4 py-2">
                  <AppStatusBadge status={app.status} />
                </td>
                <td className="px-4 py-2 text-content-secondary">
                  {app.uptime}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Status Badges ---

function WorkspaceStatusBadge({ status }: { status: string }) {
  const config: Record<string, { classes: string; label: string }> = {
    active: {
      classes: "bg-status-success/10 text-status-success",
      label: "Active",
    },
    inactive: {
      classes: "bg-status-warning/10 text-status-warning",
      label: "Inactive",
    },
    error: {
      classes: "bg-status-error/10 text-status-error",
      label: "Error",
    },
  };

  const statusConfig = config[status] || {
    classes: "bg-content-muted/10 text-content-muted",
    label: status,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${statusConfig.classes}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {statusConfig.label}
    </span>
  );
}

function AppStatusBadge({ status }: { status: string }) {
  const config: Record<string, { classes: string; label: string }> = {
    running: {
      classes: "bg-status-success/10 text-status-success",
      label: "Running",
    },
    stopped: {
      classes: "bg-status-warning/10 text-status-warning",
      label: "Stopped",
    },
    error: {
      classes: "bg-status-error/10 text-status-error",
      label: "Error",
    },
    deploying: {
      classes: "bg-status-info/10 text-status-info",
      label: "Deploying",
    },
    "removal-pending": {
      classes: "bg-content-muted/10 text-content-muted",
      label: "Removing",
    },
  };

  const statusConfig = config[status] || {
    classes: "bg-content-muted/10 text-content-muted",
    label: status,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${statusConfig.classes}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {statusConfig.label}
    </span>
  );
}
