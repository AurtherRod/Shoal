import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Search,
  Users,
  Mail,
  Sparkles,
  PauseCircle,
  Download,
  UserPlus,
} from "lucide-react";
import { apiClient } from "@/lib/apiClient";
import { LoadingState } from "@/components/feedback/LoadingState";
import type { AdminUser } from "@/types/api";

interface AdminUsersResponse {
  users: AdminUser[];
  total: number;
  page: number;
  limit: number;
}

type AccessFilter =
  | "all"
  | "waiting"
  | "invite-sent"
  | "granted"
  | "paused"
  | "deactivated";
type PeriodFilter = "all-time" | "this-week" | "this-month";

interface AdminStats {
  totalUsers: number;
  waiting: number;
  earlyAccess: number;
  paused: number;
}

export default function OverviewPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [accessFilter, setAccessFilter] = useState<AccessFilter>("all");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all-time");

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

  // Compute stats
  const stats: AdminStats = useMemo(
    () => ({
      totalUsers: users.length,
      waiting: users.filter((u) => !u.role || u.role === "user").length,
      earlyAccess: users.filter(
        (u) => u.role === "admin" || u.workspace_count > 0,
      ).length,
      paused: 0,
    }),
    [users],
  );

  // Filter users
  const filteredUsers = useMemo(() => {
    let filtered = users;

    // Search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (u) =>
          u.email.toLowerCase().includes(q) ||
          (u.name && u.name.toLowerCase().includes(q)),
      );
    }

    return filtered;
  }, [users, searchQuery]);

  const handleInvite = async (userId: string) => {
    try {
      await apiClient.post(`/api/admin/users/${userId}/invite`);
      fetchUsers();
    } catch {
      /* ignore */
    }
  };

  const handleDeactivate = async (userId: string) => {
    try {
      await apiClient.delete(`/api/admin/users/${userId}`);
      fetchUsers();
    } catch {
      /* ignore */
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">Admin</h1>
        <LoadingState variant="skeleton" count={6} />
      </div>
    );
  }

  return (
    <div className="flex min-h-full gap-0">
      {/* Left sidebar tabs */}
      <div className="w-56 pr-6 border-r border-gray-100 flex-shrink-0">
        <p className="text-[10px] uppercase tracking-wider text-gray-400 font-medium">
          Early Access
        </p>
        <h2 className="text-lg font-bold text-gray-900 mb-4">Admin</h2>

        <nav className="space-y-1">
          <SidebarTab
            active
            label="All users"
            desc="Accounts + applicants · pause / deactivate / credits"
          />
          <SidebarTab label="Waiting list" desc="Pipeline, waiting & invited" />
          <SidebarTab
            label="Early access"
            desc="In-product cohort · plan & credits"
          />
          <SidebarTab label="Referrals" desc="Share → verify → join" />
          <SidebarTab label="Emails" desc="Delivery log & broadcast" />
          <SidebarTab label="Insights" desc="Funnels & ops health" />
        </nav>
      </div>

      {/* Main content */}
      <div className="flex-1 pl-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">All users</h1>
            <p className="text-sm text-gray-500 mt-1">
              Every registered account and early-access applicant. Pause,
              deactivate, credits, and plan in one CRM.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">
              <UserPlus size={14} />
              Invite next 5
            </button>
            <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">
              <Download size={14} />
              Export
            </button>
          </div>
        </div>

        {/* Stats cards */}
        <div className="grid grid-cols-4 gap-4 mb-6">
          <StatCard
            icon={<Users size={20} />}
            value={stats.totalUsers}
            label="All users"
          />
          <StatCard
            icon={<Mail size={20} />}
            value={stats.waiting}
            label="Waiting"
          />
          <StatCard
            icon={<Sparkles size={20} />}
            value={stats.earlyAccess}
            label="Early access"
          />
          <StatCard
            icon={<PauseCircle size={20} />}
            value={stats.paused}
            label="Paused"
          />
        </div>

        {/* Search + filters */}
        <div className="mb-4">
          <div className="relative max-w-md">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or email"
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
            />
          </div>
        </div>

        {/* Filter pills */}
        <div className="flex items-center gap-6 mb-4">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-gray-400 uppercase tracking-wider">
              Access
            </span>
            <FilterPill
              active={accessFilter === "all"}
              onClick={() => setAccessFilter("all")}
            >
              All
            </FilterPill>
            <FilterPill
              active={accessFilter === "waiting"}
              onClick={() => setAccessFilter("waiting")}
            >
              Waiting
            </FilterPill>
            <FilterPill
              active={accessFilter === "invite-sent"}
              onClick={() => setAccessFilter("invite-sent")}
            >
              Invite sent
            </FilterPill>
            <FilterPill
              active={accessFilter === "granted"}
              onClick={() => setAccessFilter("granted")}
            >
              Granted
            </FilterPill>
            <FilterPill
              active={accessFilter === "paused"}
              onClick={() => setAccessFilter("paused")}
            >
              Paused
            </FilterPill>
            <FilterPill
              active={accessFilter === "deactivated"}
              onClick={() => setAccessFilter("deactivated")}
            >
              Deactivated
            </FilterPill>
          </div>
        </div>

        <div className="flex items-center gap-1.5 mb-6">
          <span className="text-xs text-gray-400 uppercase tracking-wider">
            Period
          </span>
          <FilterPill
            active={periodFilter === "all-time"}
            onClick={() => setPeriodFilter("all-time")}
          >
            All time
          </FilterPill>
          <FilterPill
            active={periodFilter === "this-week"}
            onClick={() => setPeriodFilter("this-week")}
          >
            This week
          </FilterPill>
          <FilterPill
            active={periodFilter === "this-month"}
            onClick={() => setPeriodFilter("this-month")}
          >
            This month
          </FilterPill>
        </div>

        {/* Users table */}
        <div className="border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                  Person
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                  Access
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                  Admin
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                  Plan
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                  Apps
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                  Last Active
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                  Joined
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((user) => (
                <tr
                  key={user.id}
                  className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50"
                >
                  <td className="py-3 px-4">
                    <div>
                      <p className="font-medium text-gray-900">
                        {user.name || user.email.split("@")[0]}
                      </p>
                      <p className="text-xs text-gray-500">{user.email}</p>
                      {user.workspace_count > 0 && (
                        <p className="text-[10px] text-gray-400">Has account</p>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded ${
                        user.workspace_count > 0
                          ? "text-green-700 bg-green-50"
                          : "text-amber-700 bg-amber-50"
                      }`}
                    >
                      {user.workspace_count > 0 ? "Granted" : "Waiting"}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-gray-500">
                    {user.role === "admin" ? "✓" : "·"}
                  </td>
                  <td className="py-3 px-4 text-gray-500">
                    {user.workspace_count > 0 ? "Free" : "·"}
                  </td>
                  <td className="py-3 px-4 text-gray-500">
                    {user.app_count > 0 ? `${user.app_count} req` : "·"}
                  </td>
                  <td className="py-3 px-4 text-gray-500">
                    {formatRelativeDate(user.last_login ?? null)}
                  </td>
                  <td className="py-3 px-4 text-gray-500">
                    {formatDate(user.created_at)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1">
                      <ActionButton label="View" onClick={() => {}} />
                      <ActionButton
                        label="Invite"
                        onClick={() => handleInvite(user.id)}
                      />
                      <ActionButton
                        label="Deactivate"
                        onClick={() => handleDeactivate(user.id)}
                        variant="danger"
                      />
                    </div>
                  </td>
                </tr>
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
    </div>
  );
}

// --- Sub-components ---

function SidebarTab({
  active,
  label,
  desc,
}: {
  active?: boolean;
  label: string;
  desc: string;
}) {
  return (
    <button
      className={`block w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
        active ? "bg-gray-100 text-gray-900" : "text-gray-600 hover:bg-gray-50"
      }`}
    >
      <p className={`text-sm ${active ? "font-medium" : ""}`}>{label}</p>
      <p className="text-[11px] text-gray-400 mt-0.5">{desc}</p>
    </button>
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

function FilterPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
        active ? "bg-accent text-white" : "text-gray-600 hover:bg-gray-100"
      }`}
    >
      {children}
    </button>
  );
}

function ActionButton({
  label,
  onClick,
  variant,
}: {
  label: string;
  onClick: () => void;
  variant?: "danger";
}) {
  return (
    <button
      onClick={onClick}
      className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
        variant === "danger"
          ? "border-red-200 text-red-600 hover:bg-red-50"
          : "border-gray-200 text-gray-600 hover:bg-gray-50"
      }`}
    >
      {label}
    </button>
  );
}

function formatRelativeDate(dateStr: string | null): string {
  if (!dateStr) return "·";
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return `${Math.floor(diffDays / 7)}w ago`;
}

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}
