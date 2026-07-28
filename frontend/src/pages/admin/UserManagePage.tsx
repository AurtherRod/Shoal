import { useState, useEffect, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { ConfirmDialog } from "@/components/dialogs/ConfirmDialog";
import { apiClient } from "@/lib/apiClient";
import type { AdminUser, AppInstance } from "@/types/api";

interface ServerInfo {
  id: string;
  hetzner_server_id: number | null;
  server_name: string;
  ipv4_address: string | null;
  ipv6_address: string | null;
  server_type: string;
  status: string;
  location: string;
  error_output: string | null;
  created_at: string;
}

interface UserDetails {
  workspace_slug: string | null;
  apps: Pick<AppInstance, "app_name" | "status" | "memory_limit_mb">[];
  total_memory_mb: number;
  server: ServerInfo | null;
}

export default function UserManagePage() {
  const { userId } = useParams<{ userId: string }>();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [details, setDetails] = useState<UserDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [showErrorOutput, setShowErrorOutput] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const fetchData = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    setError(null);
    try {
      const [usersRes, detailsRes] = await Promise.all([
        apiClient.get<{ users: AdminUser[] }>(
          `/api/admin/users?search=&page=1&limit=100`,
        ),
        apiClient.get<UserDetails>(`/api/admin/users/${userId}/details`),
      ]);
      const foundUser = usersRes.users.find((u) => u.id === userId) || null;
      setUser(foundUser);
      setDetails(detailsRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load user data");
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleServerAction = async (
    action: "stop" | "start" | "retry",
    serverId: string,
  ) => {
    setActionLoading(action);
    try {
      await apiClient.post(`/api/admin/servers/${serverId}/${action}`);
      await fetchData();
    } catch {
      // Error will be visible on refetch
      await fetchData();
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeleteServer = async (serverId: string) => {
    setActionLoading("delete");
    try {
      await apiClient.delete(`/api/admin/servers/${serverId}`);
      setDeleteDialogOpen(false);
      await fetchData();
    } catch {
      await fetchData();
    } finally {
      setActionLoading(null);
    }
  };

  const handleApprove = async () => {
    if (!userId) return;
    setActionLoading("approve");
    try {
      await apiClient.post(`/api/admin/users/${userId}/approve`);
      await fetchData();
    } catch {
      await fetchData();
    } finally {
      setActionLoading(null);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <LoadingState variant="spinner" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <ErrorState message={error} onRetry={fetchData} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <Link
            to="/admin/users"
            className="text-sm text-accent hover:underline mb-2 inline-block"
          >
            ← Back to Users
          </Link>
          <h1 className="text-heading-1 text-content-primary">
            {user?.email || "User"}
          </h1>
          {details?.workspace_slug && (
            <p className="text-sm text-content-secondary mt-1">
              Workspace:{" "}
              <span className="font-medium text-content-primary">
                {details.workspace_slug}
              </span>
            </p>
          )}
        </div>
      </div>

      {/* Server Card */}
      {details?.server ? (
        <ServerCard
          server={details.server}
          actionLoading={actionLoading}
          showErrorOutput={showErrorOutput}
          onToggleError={() => setShowErrorOutput(!showErrorOutput)}
          onStop={() => handleServerAction("stop", details.server!.id)}
          onStart={() => handleServerAction("start", details.server!.id)}
          onDelete={() => setDeleteDialogOpen(true)}
          onRetry={() => handleServerAction("retry", details.server!.id)}
          onCopyIp={copyToClipboard}
          formatDate={formatDate}
        />
      ) : (
        <Card>
          <CardHeader
            title="Server"
            subtitle="No server is linked to this user"
          />
          <Button
            variant="primary"
            onClick={handleApprove}
            loading={actionLoading === "approve"}
          >
            Approve & Provision
          </Button>
        </Card>
      )}

      {/* Deployed Apps */}
      {details && details.apps.length > 0 && (
        <Card>
          <CardHeader
            title="Deployed Apps"
            subtitle={`${details.apps.length} app${details.apps.length > 1 ? "s" : ""} · ${details.total_memory_mb} MB total`}
          />
          <div className="rounded-lg border border-border overflow-hidden">
            <table className="w-full text-sm" role="table">
              <thead>
                <tr className="bg-surface-elevated/50 border-b border-border">
                  <th className="text-left px-4 py-2 font-medium text-content-secondary">
                    Name
                  </th>
                  <th className="text-left px-4 py-2 font-medium text-content-secondary">
                    Status
                  </th>
                  <th className="text-right px-4 py-2 font-medium text-content-secondary">
                    Memory
                  </th>
                </tr>
              </thead>
              <tbody>
                {details.apps.map((app) => (
                  <tr
                    key={app.app_name}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-4 py-2 text-content-primary">
                      {app.app_name}
                    </td>
                    <td className="px-4 py-2">
                      <AppStatusBadge status={app.status} />
                    </td>
                    <td className="px-4 py-2 text-right text-content-secondary">
                      {app.memory_limit_mb} MB
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {details && details.apps.length === 0 && details.workspace_slug && (
        <Card>
          <CardHeader title="Deployed Apps" />
          <p className="text-sm text-content-muted">
            No apps deployed in this workspace.
          </p>
        </Card>
      )}

      {/* Delete server confirmation dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        title="Delete Server"
        message="Are you sure you want to delete this server? This action will permanently destroy the Hetzner server and cannot be undone."
        confirmLabel="Delete Server"
        cancelLabel="Cancel"
        variant="danger"
        loading={actionLoading === "delete"}
        onConfirm={() =>
          details?.server && handleDeleteServer(details.server.id)
        }
        onCancel={() => setDeleteDialogOpen(false)}
      />
    </div>
  );
}

// --- Server Card ---

interface ServerCardProps {
  server: ServerInfo;
  actionLoading: string | null;
  showErrorOutput: boolean;
  onToggleError: () => void;
  onStop: () => void;
  onStart: () => void;
  onDelete: () => void;
  onRetry: () => void;
  onCopyIp: (text: string) => void;
  formatDate: (dateStr: string) => string;
}

function ServerCard({
  server,
  actionLoading,
  showErrorOutput,
  onToggleError,
  onStop,
  onStart,
  onDelete,
  onRetry,
  onCopyIp,
  formatDate,
}: ServerCardProps) {
  return (
    <Card>
      <CardHeader
        title="Server"
        subtitle={server.server_name}
        action={<ServerStatusBadge status={server.status} />}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        <InfoField label="Server Name" value={server.server_name} />
        <InfoField
          label="IPv4 Address"
          value={server.ipv4_address || "—"}
          copyable={!!server.ipv4_address}
          onCopy={() => server.ipv4_address && onCopyIp(server.ipv4_address)}
        />
        <InfoField label="IPv6 Address" value={server.ipv6_address || "—"} />
        <InfoField label="Server Type" value={server.server_type} />
        <InfoField label="Location" value={server.location} />
        <InfoField label="Created" value={formatDate(server.created_at)} />
        {server.hetzner_server_id && (
          <InfoField
            label="Hetzner ID"
            value={String(server.hetzner_server_id)}
          />
        )}
      </div>

      {/* Error output */}
      {server.status === "error" && server.error_output && (
        <div className="mb-6">
          <button
            onClick={onToggleError}
            className="text-sm font-medium text-status-error hover:underline mb-2"
          >
            {showErrorOutput ? "▾ Hide Error Output" : "▸ Show Error Output"}
          </button>
          {showErrorOutput && (
            <div className="rounded-lg border border-status-error/30 bg-status-error/5 p-4 overflow-auto max-h-60">
              <pre className="text-xs text-status-error whitespace-pre-wrap break-words">
                {server.error_output}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Server Actions */}
      <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-border">
        <Button
          variant="secondary"
          size="sm"
          onClick={onStart}
          loading={actionLoading === "start"}
          disabled={
            actionLoading !== null ||
            server.status === "running" ||
            server.status === "provisioning" ||
            server.status === "initializing"
          }
        >
          Start Server
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={onStop}
          loading={actionLoading === "stop"}
          disabled={
            actionLoading !== null ||
            server.status === "off" ||
            server.status === "stopping"
          }
        >
          Stop Server
        </Button>
        {server.status === "error" && (
          <Button
            variant="primary"
            size="sm"
            onClick={onRetry}
            loading={actionLoading === "retry"}
            disabled={actionLoading !== null}
          >
            Retry Provisioning
          </Button>
        )}
        <Button
          variant="danger"
          size="sm"
          onClick={onDelete}
          disabled={actionLoading !== null}
        >
          Delete Server
        </Button>
      </div>
    </Card>
  );
}

// --- Server Status Badge ---

function ServerStatusBadge({ status }: { status: string }) {
  const config: Record<string, { classes: string; label: string }> = {
    running: {
      classes: "bg-status-success/10 text-status-success",
      label: "Running",
    },
    initializing: {
      classes: "bg-status-warning/10 text-status-warning",
      label: "Initializing",
    },
    provisioning: {
      classes: "bg-status-warning/10 text-status-warning",
      label: "Provisioning",
    },
    error: {
      classes: "bg-status-error/10 text-status-error",
      label: "Error",
    },
    off: {
      classes: "bg-content-muted/10 text-content-muted",
      label: "Off",
    },
    stopping: {
      classes: "bg-content-muted/10 text-content-muted",
      label: "Stopping",
    },
    deleting: {
      classes: "bg-content-muted/10 text-content-muted",
      label: "Deleting",
    },
  };

  const statusConfig = config[status] || {
    classes: "bg-content-muted/10 text-content-muted",
    label: status,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${statusConfig.classes}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {statusConfig.label}
    </span>
  );
}

// --- Info Field ---

interface InfoFieldProps {
  label: string;
  value: string;
  copyable?: boolean;
  onCopy?: () => void;
}

function InfoField({ label, value, copyable, onCopy }: InfoFieldProps) {
  return (
    <div>
      <p className="text-xs font-medium text-content-muted uppercase tracking-wide mb-1">
        {label}
      </p>
      <div className="flex items-center gap-2">
        <p className="text-sm text-content-primary font-mono">{value}</p>
        {copyable && onCopy && (
          <button
            onClick={onCopy}
            className="text-content-muted hover:text-content-primary transition-colors"
            aria-label={`Copy ${label}`}
            title="Copy to clipboard"
          >
            <svg
              className="w-3.5 h-3.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
              />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

// --- App Status Badge ---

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
