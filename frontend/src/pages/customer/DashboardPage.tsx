import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { apiClient } from "@/lib/apiClient";
import { CreateWorkspaceForm } from "@/components/workspace/CreateWorkspaceForm";
import { Card } from "@/components/ui/Card";
import { MiniChart } from "@/components/ui/MiniChart";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { ROUTES, API } from "@/lib/constants";
import type { AppInstance } from "@/types/api";

export default function DashboardPage() {
  const {
    workspace,
    apps,
    health,
    isLoading,
    error,
    fetchWorkspace,
    fetchHealth,
  } = useWorkspaceStore();

  // Metrics state — must be declared before any early returns
  interface MetricPoint {
    cpu_percent: number;
    memory_usage_mb: number;
    network_rx_bytes: number;
    network_tx_bytes: number;
    recorded_at: string;
  }
  const [metrics, setMetrics] = useState<Record<string, MetricPoint[]>>({});

  useEffect(() => {
    fetchWorkspace();
    fetchHealth();
  }, [fetchWorkspace, fetchHealth]);

  // Fetch metrics for running apps
  useEffect(() => {
    if (!workspace || !apps.length) return;
    const running = apps.filter((a) => a.status === "running");
    if (running.length === 0) return;

    const fetchMetrics = async () => {
      const results: Record<string, MetricPoint[]> = {};
      for (const app of running.slice(0, 4)) {
        try {
          const data = await apiClient.get<MetricPoint[]>(
            `${API.APP_METRICS(workspace.id, app.id)}?hours=6`,
          );
          results[app.id] = data;
        } catch {
          /* skip */
        }
      }
      setMetrics(results);
    };
    fetchMetrics();
  }, [workspace?.id, apps]);

  if (isLoading && !workspace) return <LoadingState />;
  if (error && !workspace)
    return <ErrorState message={error} onRetry={fetchWorkspace} />;

  if (!workspace) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <EmptyState
          title="No Workspace Yet"
          description="Create a workspace to start deploying and managing your apps."
        />
        <div className="mt-8">
          <CreateWorkspaceForm />
        </div>
      </div>
    );
  }

  const memoryUsed = health?.memory?.total_allocated_to_apps_mb ?? 0;
  const memoryAvailable = health?.memory?.available_capacity_mb ?? 0;
  const memoryTotal = memoryUsed + memoryAvailable;
  const memoryPercent =
    memoryTotal > 0 ? Math.round((memoryUsed / memoryTotal) * 100) : 0;
  const runningApps = apps.filter((a) => a.status === "running");
  const stoppedApps = apps.filter((a) => a.status === "stopped");

  // If no server stats available, show contact admin message
  // Only show this if health is explicitly null AND there are no apps deployed
  if (!health && apps.length === 0 && !isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">Dashboard</h1>
          <p className="text-sm text-content-muted mt-0.5">
            Welcome back — here's your workspace overview.
          </p>
        </div>
        <Card>
          <div className="text-center py-8">
            <div className="text-4xl mb-4">🖥️</div>
            <h2 className="text-lg font-semibold text-content-primary mb-2">
              No Server Attached
            </h2>
            <p className="text-sm text-content-secondary mb-4">
              Your workspace doesn't have a server provisioned yet. A server is
              required to deploy applications.
            </p>
            <p className="text-sm text-content-muted">
              Please contact your administrator at{" "}
              <a
                href="mailto:contact@shoalai.cloud"
                className="text-accent hover:underline font-medium"
              >
                contact@shoalai.cloud
              </a>
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // Metrics for charts
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">Dashboard</h1>
          <p className="text-sm text-content-muted mt-0.5">
            Welcome back — here's your workspace overview.
          </p>
        </div>
        <Link
          to={ROUTES.LITE_CATALOG}
          className="px-4 py-2 rounded-full bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors shadow-sm"
        >
          Deploy App
        </Link>
      </div>

      {/* Stats Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Running Apps"
          value={runningApps.length.toString()}
          icon="running"
          color="success"
        />
        <StatCard
          label="Stopped Apps"
          value={stoppedApps.length.toString()}
          icon="stopped"
          color="muted"
        />
        <StatCard
          label="Memory Used"
          value={`${memoryUsed} MB`}
          subtitle={`of ${memoryTotal} MB`}
          icon="memory"
          color="accent"
        />
        <StatCard
          label="Available"
          value={`${memoryAvailable} MB`}
          subtitle={`${100 - memoryPercent}% free`}
          icon="available"
          color="info"
        />
      </div>

      {/* Main Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Memory Usage Chart */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-base font-semibold text-content-primary">
              Resource Allocation
            </h3>
            <span className="text-xs text-content-muted bg-bg-secondary px-2 py-1 rounded-full">
              {memoryPercent}% used
            </span>
          </div>
          <MemoryBar apps={apps} total={memoryTotal} />
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {apps.slice(0, 4).map((app) => (
              <div key={app.id} className="flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${app.status === "running" ? "bg-status-success" : "bg-content-muted"}`}
                />
                <span className="text-xs text-content-secondary truncate">
                  {app.app_name}
                </span>
                <span className="text-xs text-content-muted ml-auto">
                  {app.memory_limit_mb}MB
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* Quick Info */}
        <Card>
          <h3 className="text-base font-semibold text-content-primary mb-4">
            Workspace
          </h3>
          <div className="space-y-4">
            <InfoRow label="Name" value={workspace.slug} />
            <InfoRow label="Schema" value={workspace.db_schema_name} />
            <InfoRow
              label="Created"
              value={new Date(workspace.created_at).toLocaleDateString()}
            />
            <InfoRow label="Total Apps" value={apps.length.toString()} />
            <InfoRow
              label="Instances"
              value={`${health?.memory?.running_instances ?? 0} active`}
            />
          </div>
        </Card>
      </div>

      {/* Metrics Charts */}
      {runningApps.length > 0 && Object.keys(metrics).length > 0 && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-content-primary">
              Live Metrics (Last 6h)
            </h3>
            <span className="text-xs text-content-muted">
              Updates every 60s
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {runningApps.slice(0, 4).map((app) => {
              const appMetrics = metrics[app.id];
              if (!appMetrics || appMetrics.length < 2) return null;
              const cpuData = appMetrics.map((m) => Number(m.cpu_percent));
              const memData = appMetrics.map((m) => Number(m.memory_usage_mb));
              const lastCpu = cpuData[cpuData.length - 1]?.toFixed(1) || "0";
              const lastMem = memData[memData.length - 1]?.toFixed(0) || "0";
              return (
                <div
                  key={app.id}
                  className="space-y-3 p-3 rounded-lg bg-bg-secondary/50"
                >
                  <p className="text-sm font-medium text-content-primary">
                    {app.app_name}
                  </p>
                  <MiniChart
                    data={cpuData}
                    label="CPU"
                    currentValue={lastCpu}
                    unit="%"
                    color="rgb(var(--color-accent))"
                  />
                  <MiniChart
                    data={memData}
                    label="Memory"
                    currentValue={lastMem}
                    unit=" MB"
                    color="rgb(var(--color-status-info))"
                  />
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* App List */}
      {apps.length > 0 && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-content-primary">
              Deployed Apps
            </h3>
            <Link
              to={ROUTES.INSTALLED}
              className="text-xs text-accent font-medium hover:underline"
            >
              Manage →
            </Link>
          </div>
          <div className="divide-y divide-border">
            {apps.map((app) => (
              <AppRow key={app.id} app={app} />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

// --- Sub-components ---

function StatCard({
  label,
  value,
  subtitle,
  icon,
  color,
}: {
  label: string;
  value: string;
  subtitle?: string;
  icon: string;
  color: string;
}) {
  const iconBg =
    color === "success"
      ? "bg-status-success/10 text-status-success"
      : color === "accent"
        ? "bg-accent/10 text-accent"
        : color === "info"
          ? "bg-status-info/10 text-status-info"
          : "bg-bg-secondary text-content-muted";

  return (
    <Card className="!p-4">
      <div className="flex items-start gap-3">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center ${iconBg}`}
        >
          {icon === "running" && (
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z"
              />
            </svg>
          )}
          {icon === "stopped" && (
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M5.25 7.5A2.25 2.25 0 017.5 5.25h9a2.25 2.25 0 012.25 2.25v9a2.25 2.25 0 01-2.25 2.25h-9a2.25 2.25 0 01-2.25-2.25v-9z"
              />
            </svg>
          )}
          {icon === "memory" && (
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25zm.75-12h9v9h-9v-9z"
              />
            </svg>
          )}
          {icon === "available" && (
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125"
              />
            </svg>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-content-muted font-medium">{label}</p>
          <p className="text-xl font-bold text-content-primary mt-0.5">
            {value}
          </p>
          {subtitle && (
            <p className="text-[11px] text-content-muted">{subtitle}</p>
          )}
        </div>
      </div>
    </Card>
  );
}

function MemoryBar({ apps, total }: { apps: AppInstance[]; total: number }) {
  const segments = useMemo(() => {
    if (total === 0) return [];
    return apps.map((app) => ({
      name: app.app_name,
      percent: (app.memory_limit_mb / total) * 100,
      status: app.status,
    }));
  }, [apps, total]);

  const usedPercent = segments.reduce((sum, s) => sum + s.percent, 0);

  return (
    <div className="space-y-2">
      <div className="w-full h-5 bg-bg-secondary rounded-full overflow-hidden flex">
        {segments.map((seg, i) => (
          <div
            key={i}
            className={`h-full transition-all ${seg.status === "running" ? "bg-accent" : "bg-content-muted/40"}`}
            style={{ width: `${seg.percent}%` }}
            title={`${seg.name}: ${seg.percent.toFixed(1)}%`}
          />
        ))}
        <div className="h-full flex-1 bg-bg-secondary" />
      </div>
      <div className="flex justify-between text-[11px] text-content-muted">
        <span>{usedPercent.toFixed(0)}% allocated</span>
        <span>{(100 - usedPercent).toFixed(0)}% free</span>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-content-muted">{label}</span>
      <span className="text-sm font-medium text-content-primary">{value}</span>
    </div>
  );
}

function AppRow({ app }: { app: AppInstance }) {
  return (
    <Link
      to={`/installed/apps/${app.id}`}
      className="flex items-center gap-3 py-3 hover:bg-bg-secondary/50 -mx-2 px-2 rounded-lg transition-colors"
    >
      <span
        className={`w-2.5 h-2.5 rounded-full shrink-0 ${app.status === "running" ? "bg-status-success" : app.status === "stopped" ? "bg-content-muted" : "bg-status-warning"}`}
      />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-content-primary">
          {app.app_name}
        </p>
        <p className="text-xs text-content-muted truncate">
          {app.subdomain_url || "No URL assigned"}
        </p>
      </div>
      <span
        className={`text-xs font-medium px-2 py-0.5 rounded-full ${app.status === "running" ? "bg-status-success/10 text-status-success" : "bg-bg-secondary text-content-muted"}`}
      >
        {app.status}
      </span>
      <span className="text-xs text-content-muted">
        {app.memory_limit_mb} MB
      </span>
    </Link>
  );
}
