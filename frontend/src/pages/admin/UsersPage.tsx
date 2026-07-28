import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { EmptyState } from "@/components/feedback/EmptyState";
import { ConfirmDialog } from "@/components/dialogs/ConfirmDialog";
import { apiClient } from "@/lib/apiClient";
import { CONFIG } from "@/lib/constants";
import type { AdminUser, AppInstance } from "@/types/api";

interface AdminUsersResponse {
  users: AdminUser[];
  total: number;
  page: number;
  limit: number;
}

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

export default function UsersPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search
  const [searchQuery, setSearchQuery] = useState("");

  // Expanded row
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [userDetails, setUserDetails] = useState<UserDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Disable user dialog
  const [disableTarget, setDisableTarget] = useState<AdminUser | null>(null);
  const [isDisabling, setIsDisabling] = useState(false);

  const pageSize = CONFIG.ADMIN_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
      });
      if (searchQuery.length >= CONFIG.SEARCH_MIN_CHARS) {
        params.set("search", searchQuery);
      }
      const data = await apiClient.get<AdminUsersResponse>(
        `/api/admin/users?${params.toString()}`,
      );
      setUsers(data.users);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setIsLoading(false);
    }
  }, [page, pageSize, searchQuery]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Reset page when search changes
  useEffect(() => {
    setPage(1);
  }, [searchQuery]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
  };

  const handleRowClick = async (user: AdminUser) => {
    if (expandedUserId === user.id) {
      setExpandedUserId(null);
      setUserDetails(null);
      return;
    }

    setExpandedUserId(user.id);
    setUserDetails(null);
    setDetailsLoading(true);

    try {
      const details = await apiClient.get<UserDetails>(
        `/api/admin/users/${user.id}/details`,
      );
      setUserDetails(details);
    } catch {
      setUserDetails({
        workspace_slug: user.workspace_slug,
        apps: [],
        total_memory_mb: 0,
        server: null,
      });
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleDisableClick = (e: React.MouseEvent, user: AdminUser) => {
    e.stopPropagation();
    setDisableTarget(user);
  };

  const handleEnableClick = async (e: React.MouseEvent, user: AdminUser) => {
    e.stopPropagation();
    try {
      await apiClient.post(`/api/admin/users/${user.id}/enable`);
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, is_disabled: false } : u)),
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteClick = async (e: React.MouseEvent, user: AdminUser) => {
    e.stopPropagation();
    if (
      !window.confirm(
        `Permanently delete "${user.email}" and all their data? This cannot be undone.`,
      )
    )
      return;
    try {
      await apiClient.delete(`/api/admin/users/${user.id}`);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setTotal((t) => t - 1);
    } catch {
      // ignore
    }
  };

  const handleDisableConfirm = async () => {
    if (!disableTarget) return;

    setIsDisabling(true);
    try {
      await apiClient.post(`/api/admin/users/${disableTarget.id}/disable`);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === disableTarget.id ? { ...u, is_disabled: true } : u,
        ),
      );
      setDisableTarget(null);
    } catch {
      // Error is handled via toast by the caller in production;
      // for now we just close the dialog
      setDisableTarget(null);
    } finally {
      setIsDisabling(false);
    }
  };

  const handleDisableCancel = () => {
    setDisableTarget(null);
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const isSearchActive = searchQuery.length >= CONFIG.SEARCH_MIN_CHARS;

  return (
    <div className="space-y-6">
      <h1 className="text-heading-1 text-content-primary">User Management</h1>

      {/* Search */}
      <Card>
        <div className="max-w-md">
          <Input
            placeholder="Search users by email (min 3 characters)..."
            value={searchQuery}
            onChange={handleSearchChange}
            aria-label="Search users by email"
          />
        </div>
      </Card>

      {/* Loading */}
      {isLoading && <LoadingState variant="spinner" />}

      {/* Error */}
      {!isLoading && error && (
        <ErrorState message={error} onRetry={fetchUsers} />
      )}

      {/* Empty state for search with no results */}
      {!isLoading && !error && users.length === 0 && isSearchActive && (
        <EmptyState
          title="No users found"
          description={`No users match "${searchQuery}". Try a different search term.`}
        />
      )}

      {/* Empty state when no users at all */}
      {!isLoading && !error && users.length === 0 && !isSearchActive && (
        <EmptyState
          title="No users registered"
          description="Users will appear here once they register on the platform."
        />
      )}

      {/* Users table */}
      {!isLoading && !error && users.length > 0 && (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" role="table">
              <thead>
                <tr className="border-b border-border bg-surface-elevated/50">
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Email
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Registered
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Workspace
                  </th>
                  <th className="text-left px-6 py-3 font-medium text-content-secondary">
                    Status
                  </th>
                  <th className="text-right px-6 py-3 font-medium text-content-secondary">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <UserRow
                    key={user.id}
                    user={user}
                    isExpanded={expandedUserId === user.id}
                    userDetails={
                      expandedUserId === user.id ? userDetails : null
                    }
                    detailsLoading={
                      expandedUserId === user.id && detailsLoading
                    }
                    onRowClick={handleRowClick}
                    onDisableClick={handleDisableClick}
                    onEnableClick={handleEnableClick}
                    onDeleteClick={handleDeleteClick}
                    onManageClick={(e, u) => {
                      e.stopPropagation();
                      navigate(`/admin/users/${u.id}/manage`);
                    }}
                    formatDate={formatDate}
                  />
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-border">
            <p className="text-sm text-content-secondary">
              Showing {(page - 1) * pageSize + 1}–
              {Math.min(page * pageSize, total)} of {total} users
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

      {/* Disable User Confirmation Dialog */}
      <ConfirmDialog
        open={disableTarget !== null}
        title="Disable User Account"
        message={
          disableTarget
            ? `Are you sure you want to disable the account for "${disableTarget.email}"? They will no longer be able to access the platform.`
            : ""
        }
        confirmLabel="Disable Account"
        cancelLabel="Cancel"
        variant="danger"
        loading={isDisabling}
        onConfirm={handleDisableConfirm}
        onCancel={handleDisableCancel}
      />
    </div>
  );
}

// --- UserRow sub-component ---

interface UserRowProps {
  user: AdminUser;
  isExpanded: boolean;
  userDetails: UserDetails | null;
  detailsLoading: boolean;
  onRowClick: (user: AdminUser) => void;
  onDisableClick: (e: React.MouseEvent, user: AdminUser) => void;
  onEnableClick: (e: React.MouseEvent, user: AdminUser) => void;
  onDeleteClick: (e: React.MouseEvent, user: AdminUser) => void;
  onManageClick: (e: React.MouseEvent, user: AdminUser) => void;
  formatDate: (dateStr: string) => string;
}

function UserRow({
  user,
  isExpanded,
  userDetails,
  detailsLoading,
  onRowClick,
  onDisableClick,
  onEnableClick,
  onDeleteClick,
  onManageClick,
  formatDate,
}: UserRowProps) {
  return (
    <>
      <tr
        className="border-b border-border hover:bg-surface-elevated/30 cursor-pointer transition-colors"
        onClick={() => onRowClick(user)}
        aria-expanded={isExpanded}
        role="row"
      >
        <td className="px-6 py-4 text-content-primary font-medium">
          {user.email}
        </td>
        <td className="px-6 py-4 text-content-secondary">
          {formatDate(user.registered_at)}
        </td>
        <td className="px-6 py-4 text-content-secondary">
          {user.workspace_slug ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-status-success/10 text-status-success">
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              Active
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-content-muted/10 text-content-muted">
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              No workspace
            </span>
          )}
        </td>
        <td className="px-6 py-4">
          {user.is_disabled ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-status-error/10 text-status-error">
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              Disabled
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-status-success/10 text-status-success">
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              Active
            </span>
          )}
        </td>
        <td className="px-6 py-4 text-right">
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={(e) => onManageClick(e, user)}
              aria-label={`Manage user ${user.email}`}
            >
              Manage
            </Button>
            {user.is_disabled ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={(e) => onEnableClick(e, user)}
                aria-label={`Enable user ${user.email}`}
              >
                Enable
              </Button>
            ) : (
              <Button
                variant="danger"
                size="sm"
                onClick={(e) => onDisableClick(e, user)}
                aria-label={`Disable user ${user.email}`}
              >
                Disable
              </Button>
            )}
            <Button
              variant="danger"
              size="sm"
              onClick={(e) => onDeleteClick(e, user)}
              aria-label={`Delete user ${user.email}`}
            >
              Delete
            </Button>
          </div>
        </td>
      </tr>

      {/* Expanded details row */}
      {isExpanded && (
        <tr className="bg-surface-elevated/20" role="row">
          <td colSpan={5} className="px-6 py-4">
            <ExpandedUserDetails
              user={user}
              details={userDetails}
              isLoading={detailsLoading}
            />
          </td>
        </tr>
      )}
    </>
  );
}

// --- ExpandedUserDetails sub-component ---

interface ExpandedUserDetailsProps {
  user: AdminUser;
  details: UserDetails | null;
  isLoading: boolean;
}

function ExpandedUserDetails({
  user,
  details,
  isLoading,
}: ExpandedUserDetailsProps) {
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-content-secondary py-2">
        <svg
          className="animate-spin h-4 w-4 text-accent"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
        Loading user details...
      </div>
    );
  }

  if (!details) return null;

  return (
    <div className="space-y-4">
      {/* Workspace info */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <p className="text-xs font-medium text-content-muted uppercase tracking-wide mb-1">
            Workspace Slug
          </p>
          <p className="text-sm text-content-primary">
            {user.workspace_slug || "—"}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-content-muted uppercase tracking-wide mb-1">
            Memory Consumption
          </p>
          <p className="text-sm text-content-primary">
            {details.total_memory_mb} MB
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-content-muted uppercase tracking-wide mb-1">
            Deployed Apps
          </p>
          <p className="text-sm text-content-primary">{details.apps.length}</p>
        </div>
      </div>

      {/* Deployed apps list */}
      {details.apps.length > 0 && (
        <div>
          <p className="text-xs font-medium text-content-muted uppercase tracking-wide mb-2">
            Apps
          </p>
          <div className="rounded-lg border border-border overflow-hidden">
            <table className="w-full text-sm">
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
        </div>
      )}

      {details.apps.length === 0 && user.workspace_slug && (
        <p className="text-sm text-content-muted">
          No apps deployed in this workspace.
        </p>
      )}
    </div>
  );
}

// --- AppStatusBadge sub-component ---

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
