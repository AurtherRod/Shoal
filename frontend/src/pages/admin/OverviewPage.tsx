import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Search,
  Users,
  Server,
  ShieldAlert,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { apiClient } from "@/lib/apiClient";
import { LoadingState } from "@/components/feedback/LoadingState";
import { AdminAnalytics } from "./AdminAnalytics";
import type { AdminUser, AdminUserDetails } from "@/types/api";

interface AdminUsersResponse {
  users: AdminUser[];
  total: number;
  page: number;
  limit: number;
}

interface AdminStats {
  totalUsers: number;
  withWorkspace: number;
  admins: number;
  disabled: number;
}

export default function OverviewPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [userDetails, setUserDetails] = useState<AdminUserDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.get<AdminUsersResponse>(
        "/api/admin/users?limit=100",
      );
      setUsers(response.users);
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Compute stats from actual data
  const stats: AdminStats = useMemo(
    () => ({
      totalUsers: users.length,
      withWorkspace: users.filter((u) => u.workspace_slug !== null).length,
      admins: users.filter((u) => u.role === "admin").length,
      disabled: users.filter((u) => u.is_disabled).length,
    }),
    [users],
  );

  // Client-side search filter
  const filteredUsers = useMemo(() => {
    if (!searchQuery) return users;
    const q = searchQuery.toLowerCase();
    return users.filter((u) => u.email.toLowerCase().includes(q));
  }, [users, searchQuery]);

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
      const details = await apiClient.get<AdminUserDetails>(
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

  const handleDisable = async (userId: string) => {
    try {
      await apiClient.post(`/api/admin/users/${userId}/disable`);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, is_disabled: true } : u)),
      );
    } catch {
      /* ignore */
    }
  };

  const handleEnable = async (userId: string) => {
    try {
      await apiClient.post(`/api/admin/users/${userId}/enable`);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, is_disabled: false } : u)),
      );
    } catch {
      /* ignore */
    }
  };

  const handleDelete = async (userId: string) => {
    if (
      !window.confirm(
        "Permanently delete this user and all their data? This cannot be undone.",
      )
    )
      return;
    try {
      await apiClient.delete(`/api/admin/users/${userId}`);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      if (expandedUserId === userId) {
        setExpandedUserId(null);
        setUserDetails(null);
      }
    } catch {
      /* ignore */
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">Admin Overview</h1>
        <LoadingState variant="skeleton" count={6} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Admin Overview</h1>
        <p className="text-sm text-gray-500 mt-1">
          Manage users, view workspace status, and control access.
        </p>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-4 gap-4">
        <StatCard
          icon={<Users size={20} />}
          value={stats.totalUsers}
          label="Total users"
        />
        <StatCard
          icon={<Server size={20} />}
          value={stats.withWorkspace}
          label="With workspace"
        />
        <StatCard
          icon={<ShieldAlert size={20} />}
          value={stats.admins}
          label="Admins"
        />
        <StatCard
          icon={<Users size={20} />}
          value={stats.disabled}
          label="Disabled"
        />
      </div>

      {/* Analytics Charts */}
      <AdminAnalytics users={users} />

      {/* Search */}
      <div className="relative max-w-md">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by email..."
          className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
        />
      </div>

      {/* Users table */}
      <div className="border border-gray-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider w-8" />
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Email
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Role
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Workspace
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Status
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Registered
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                isExpanded={expandedUserId === user.id}
                userDetails={expandedUserId === user.id ? userDetails : null}
                detailsLoading={expandedUserId === user.id && detailsLoading}
                onRowClick={handleRowClick}
                onDisable={handleDisable}
                onEnable={handleEnable}
                onDelete={handleDelete}
              />
            ))}
          </tbody>
        </table>

        {filteredUsers.length === 0 && (
          <div className="py-12 text-center text-gray-400 text-sm">
            No users found.
          </div>
        )}
      </div>
    </div>
  );
}

// --- Sub-components ---

function UserRow({
  user,
  isExpanded,
  userDetails,
  detailsLoading,
  onRowClick,
  onDisable,
  onEnable,
  onDelete,
}: {
  user: AdminUser;
  isExpanded: boolean;
  userDetails: AdminUserDetails | null;
  detailsLoading: boolean;
  onRowClick: (user: AdminUser) => void;
  onDisable: (userId: string) => void;
  onEnable: (userId: string) => void;
  onDelete: (userId: string) => void;
}) {
  return (
    <>
      <tr
        className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50 cursor-pointer"
        onClick={() => onRowClick(user)}
      >
        <td className="py-3 px-4 text-gray-400">
          {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </td>
        <td className="py-3 px-4">
          <p className="font-medium text-gray-900">{user.email}</p>
        </td>
        <td className="py-3 px-4 text-gray-600">
          {user.role === "admin" ? (
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-purple-50 text-purple-700">
              Admin
            </span>
          ) : (
            <span className="text-xs text-gray-500">User</span>
          )}
        </td>
        <td className="py-3 px-4 text-gray-600">
          {user.workspace_slug ? (
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-green-50 text-green-700">
              {user.workspace_slug}
            </span>
          ) : (
            <span className="text-xs text-gray-400">None</span>
          )}
        </td>
        <td className="py-3 px-4">
          {user.is_disabled ? (
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-red-50 text-red-700">
              Disabled
            </span>
          ) : (
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-green-50 text-green-700">
              Active
            </span>
          )}
        </td>
        <td className="py-3 px-4 text-gray-500">
          {formatDate(user.registered_at)}
        </td>
        <td className="py-3 px-4">
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <ActionButton label="View" onClick={() => onRowClick(user)} />
            {user.is_disabled ? (
              <ActionButton label="Enable" onClick={() => onEnable(user.id)} />
            ) : (
              <ActionButton
                label="Disable"
                onClick={() => onDisable(user.id)}
                variant="warning"
              />
            )}
            <ActionButton
              label="Delete"
              onClick={() => onDelete(user.id)}
              variant="danger"
            />
          </div>
        </td>
      </tr>

      {/* Expanded details row */}
      {isExpanded && (
        <tr className="bg-gray-50/50">
          <td colSpan={7} className="px-4 py-4">
            <ExpandedDetails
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

function ExpandedDetails({
  user,
  details,
  isLoading,
}: {
  user: AdminUser;
  details: AdminUserDetails | null;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500 py-2">
        <svg
          className="animate-spin h-4 w-4 text-gray-400"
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
        Loading details...
      </div>
    );
  }

  if (!details) return null;

  return (
    <div className="space-y-4 pl-8">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">
            Workspace
          </p>
          <p className="text-sm text-gray-900">
            {details.workspace_slug ?? "No workspace"}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">
            Total Memory
          </p>
          <p className="text-sm text-gray-900">{details.total_memory_mb} MB</p>
        </div>
        <div>
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">
            Deployed Apps
          </p>
          <p className="text-sm text-gray-900">{details.apps.length}</p>
        </div>
      </div>

      {/* Server info */}
      {details.server && (
        <div>
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
            Server
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
            <div>
              <span className="text-gray-500">Name:</span>{" "}
              <span className="text-gray-900">
                {details.server.server_name}
              </span>
            </div>
            <div>
              <span className="text-gray-500">Type:</span>{" "}
              <span className="text-gray-900">
                {details.server.server_type}
              </span>
            </div>
            <div>
              <span className="text-gray-500">IP:</span>{" "}
              <span className="text-gray-900">
                {details.server.ipv4_address ?? "—"}
              </span>
            </div>
            <div>
              <span className="text-gray-500">Status:</span>{" "}
              <span className="text-gray-900">{details.server.status}</span>
            </div>
          </div>
        </div>
      )}

      {/* Apps list */}
      {details.apps.length > 0 && (
        <div>
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
            Apps
          </p>
          <div className="rounded-lg border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left px-4 py-2 font-medium text-gray-500 text-xs">
                    App
                  </th>
                  <th className="text-left px-4 py-2 font-medium text-gray-500 text-xs">
                    Status
                  </th>
                  <th className="text-right px-4 py-2 font-medium text-gray-500 text-xs">
                    Memory
                  </th>
                </tr>
              </thead>
              <tbody>
                {details.apps.map((app) => (
                  <tr
                    key={app.app_name}
                    className="border-b border-gray-100 last:border-0"
                  >
                    <td className="px-4 py-2 text-gray-900">{app.app_name}</td>
                    <td className="px-4 py-2">
                      <AppStatusBadge status={app.status} />
                    </td>
                    <td className="px-4 py-2 text-right text-gray-500">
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
        <p className="text-sm text-gray-400">
          No apps deployed in this workspace.
        </p>
      )}
    </div>
  );
}

function AppStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    running: "bg-green-50 text-green-700",
    stopped: "bg-amber-50 text-amber-700",
    error: "bg-red-50 text-red-700",
    deploying: "bg-blue-50 text-blue-700",
    "removal-pending": "bg-gray-100 text-gray-500",
  };

  return (
    <span
      className={`text-xs font-medium px-2 py-0.5 rounded ${styles[status] ?? "bg-gray-100 text-gray-500"}`}
    >
      {status}
    </span>
  );
}

function StatCard({
  icon,
  value,
  label,
}: {
  icon: React.ReactNode;
  value: number;
  label: string;
}) {
  return (
    <div className="border border-gray-200 rounded-xl p-4">
      <div className="text-gray-400 mb-2">{icon}</div>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </div>
  );
}

function ActionButton({
  label,
  onClick,
  variant,
}: {
  label: string;
  onClick: () => void;
  variant?: "danger" | "warning";
}) {
  const variantClasses =
    variant === "danger"
      ? "border-red-200 text-red-600 hover:bg-red-50"
      : variant === "warning"
        ? "border-amber-200 text-amber-600 hover:bg-amber-50"
        : "border-gray-200 text-gray-600 hover:bg-gray-50";

  return (
    <button
      onClick={onClick}
      className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${variantClasses}`}
    >
      {label}
    </button>
  );
}

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}
