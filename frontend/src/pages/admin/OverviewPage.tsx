import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardHeader } from "@/components/ui/Card";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Button } from "@/components/ui/Button";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { apiClient } from "@/lib/apiClient";
import { API, CONFIG } from "@/lib/constants";
import type { HealthResponse, AuditEvent } from "@/types/api";

/** Summary statistics for the platform overview cards */
interface PlatformStats {
  totalUsers: number;
  totalWorkspaces: number;
  totalDeployedApps: number;
  totalRunningInstances: number;
}

export default function OverviewPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchData = useCallback(async () => {
    try {
      // Fetch health metrics
      const healthData = await apiClient.get<HealthResponse>(API.HEALTH);
      setHealth(healthData);

      // Fetch platform stats
      // TODO: Replace with actual admin endpoint GET /api/admin/stats when available
      // For now, derive running instances from health data
      const statsData: PlatformStats = {
        totalUsers: 0,
        totalWorkspaces: 0,
        totalDeployedApps: 0,
        totalRunningInstances: healthData.memory?.running_instances ?? 0,
      };

      try {
        const adminStats =
          await apiClient.get<PlatformStats>("/api/admin/stats");
        statsData.totalUsers = adminStats.totalUsers;
        statsData.totalWorkspaces = adminStats.totalWorkspaces;
        statsData.totalDeployedApps = adminStats.totalDeployedApps;
        statsData.totalRunningInstances = adminStats.totalRunningInstances;
      } catch {
        // Admin stats endpoint may not exist yet; use health data fallback
      }

      setStats(statsData);

      // Fetch recent activity events
      // TODO: Replace with actual admin endpoint GET /api/admin/events when available
      try {
        const eventsData = await apiClient.get<{ events: AuditEvent[] }>(
          "/api/admin/events?limit=20",
        );
        setEvents(eventsData.events);
      } catch {
        // Events endpoint may not exist yet; leave empty
        setEvents([]);
      }

      setError(null);
      setLastRefreshed(new Date());
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load overview data";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();

    // Auto-refresh every 30 seconds
    intervalRef.current = setInterval(
      fetchData,
      CONFIG.HEALTH_POLL_INTERVAL_MS,
    );

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [fetchData]);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-heading-2 text-content-primary">Admin Overview</h1>
        <LoadingState variant="skeleton" count={4} />
      </div>
    );
  }

  if (error && !health) {
    return (
      <div className="space-y-6">
        <h1 className="text-heading-2 text-content-primary">Admin Overview</h1>
        <ErrorState message={error} onRetry={fetchData} />
      </div>
    );
  }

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
      {/* Page header with last refreshed timestamp */}
      <div className="flex items-center justify-between">
        <h1 className="text-heading-2 text-content-primary">Admin Overview</h1>
        <div className="flex items-center gap-3">
          {lastRefreshed && (
            <span className="text-caption text-content-muted">
              Last refreshed: {lastRefreshed.toLocaleTimeString()}
            </span>
          )}
          <Button variant="ghost" size="sm" onClick={fetchData}>
            Refresh
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          title="Total Users"
          value={stats?.totalUsers ?? 0}
          icon={<UsersIcon />}
        />
        <SummaryCard
          title="Total Workspaces"
          value={stats?.totalWorkspaces ?? 0}
          icon={<WorkspacesIcon />}
        />
        <SummaryCard
          title="Deployed Apps"
          value={stats?.totalDeployedApps ?? 0}
          icon={<AppsIcon />}
        />
        <SummaryCard
          title="Running Instances"
          value={stats?.totalRunningInstances ?? 0}
          icon={<RunningIcon />}
        />
      </div>

      {/* Platform Health Metrics */}
      <Card>
        <CardHeader
          title="Platform Health"
          subtitle="Infrastructure resource usage"
        />
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <MetricItem
              label="Infrastructure Reserved"
              value={`${memory?.infrastructure_reserved_mb ?? 0} MB`}
            />
            <MetricItem
              label="Allocated to Apps"
              value={`${memory?.total_allocated_to_apps_mb ?? 0} MB`}
            />
            <MetricItem
              label="Available Capacity"
              value={`${memory?.available_capacity_mb ?? 0} MB`}
            />
          </div>
          <ProgressBar used={usedMemory} total={totalMemory} />
        </div>
      </Card>

      {/* Recent Activity Events */}
      <Card>
        <CardHeader
          title="Recent Activity"
          subtitle="Last 20 platform events"
        />
        {events.length === 0 ? (
          <p className="text-sm text-content-muted py-4 text-center">
            No recent activity events.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-6 px-6">
            <table className="w-full text-sm" role="table">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="pb-2 pr-4 font-medium text-content-secondary">
                    Type
                  </th>
                  <th className="pb-2 pr-4 font-medium text-content-secondary">
                    User
                  </th>
                  <th className="pb-2 pr-4 font-medium text-content-secondary">
                    Timestamp
                  </th>
                  <th className="pb-2 font-medium text-content-secondary">
                    Resource
                  </th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr
                    key={event.id}
                    className="border-b border-border/50 last:border-b-0"
                  >
                    <td className="py-2.5 pr-4">
                      <EventTypeBadge type={event.event_type} />
                    </td>
                    <td className="py-2.5 pr-4 text-content-primary">
                      {event.user_email}
                    </td>
                    <td className="py-2.5 pr-4 text-content-secondary">
                      {formatTimestamp(event.timestamp)}
                    </td>
                    <td className="py-2.5 text-content-secondary">
                      {event.workspace_slug ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// --- Sub-components ---

interface SummaryCardProps {
  title: string;
  value: number;
  icon: React.ReactNode;
}

function SummaryCard({ title, value, icon }: SummaryCardProps) {
  return (
    <Card>
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-lg bg-accent/10 flex items-center justify-center text-accent">
          {icon}
        </div>
        <div>
          <p className="text-2xl font-bold text-content-primary">{value}</p>
          <p className="text-sm text-content-secondary">{title}</p>
        </div>
      </div>
    </Card>
  );
}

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

interface EventTypeBadgeProps {
  type: string;
}

function EventTypeBadge({ type }: EventTypeBadgeProps) {
  const colorMap: Record<string, string> = {
    registration: "bg-status-info/10 text-status-info",
    deployment: "bg-status-success/10 text-status-success",
    uninstall: "bg-status-error/10 text-status-error",
    lifecycle: "bg-status-warning/10 text-status-warning",
    login: "bg-accent/10 text-accent",
  };

  const colorClass = colorMap[type] ?? "bg-content-muted/10 text-content-muted";

  return (
    <span
      className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${colorClass}`}
    >
      {type}
    </span>
  );
}

function formatTimestamp(timestamp: string): string {
  try {
    const date = new Date(timestamp);
    return date.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return timestamp;
  }
}

// --- Icons ---

function UsersIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
      />
    </svg>
  );
}

function WorkspacesIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z"
      />
    </svg>
  );
}

function AppsIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z"
      />
    </svg>
  );
}

function RunningIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z"
      />
    </svg>
  );
}
