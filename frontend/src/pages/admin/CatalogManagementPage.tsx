import { useState, useEffect, useCallback, useMemo } from "react";
import { Search, Package } from "lucide-react";
import { apiClient } from "@/lib/apiClient";
import { useNotificationStore } from "@/stores/notificationStore";
import { LoadingState } from "@/components/feedback/LoadingState";
import type { CatalogEntry } from "@/types/api";

type StatusFilter = "all" | "production" | "coming-soon" | "disabled";

export default function CatalogManagementPage() {
  const [apps, setApps] = useState<CatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const addToast = useNotificationStore((s) => s.addToast);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.get<{ apps: CatalogEntry[] }>(
        "/api/admin/catalog",
      );
      setApps(response.apps);
    } catch {
      // Fallback to public catalog if admin endpoint doesn't exist
      try {
        const response = await apiClient.get<{ apps: CatalogEntry[] }>(
          "/api/catalog",
        );
        setApps(response.apps);
      } catch {
        setApps([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  // Filter apps
  const filteredApps = useMemo(() => {
    let filtered = apps;

    if (statusFilter !== "all") {
      filtered = filtered.filter((a) => a.status === statusFilter);
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (a) =>
          a.app_name.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q),
      );
    }

    return filtered;
  }, [apps, statusFilter, searchQuery]);

  // Stats
  const stats = useMemo(
    () => ({
      total: apps.length,
      production: apps.filter((a) => a.status === "production").length,
      comingSoon: apps.filter((a) => a.status === "coming-soon").length,
      disabled: apps.filter((a) => a.status === "disabled").length,
    }),
    [apps],
  );

  const handleStatusChange = async (appName: string, newStatus: string) => {
    try {
      await apiClient.put(`/api/admin/catalog/${appName}/status`, {
        status: newStatus,
      });
      setApps((prev) =>
        prev.map((a) =>
          a.app_name === appName
            ? { ...a, status: newStatus as CatalogEntry["status"] }
            : a,
        ),
      );
      addToast({ type: "success", message: `${appName} → ${newStatus}` });
    } catch (err) {
      addToast({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to update status",
      });
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">App Catalog</h1>
        <LoadingState variant="skeleton" count={6} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          App Catalog Management
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Manage app lifecycle: production, coming soon, or disabled.{" "}
          {apps.length} apps in catalog.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4">
        <StatPill
          label="Total"
          value={stats.total}
          active={statusFilter === "all"}
          onClick={() => setStatusFilter("all")}
        />
        <StatPill
          label="Production"
          value={stats.production}
          color="green"
          active={statusFilter === "production"}
          onClick={() => setStatusFilter("production")}
        />
        <StatPill
          label="Coming Soon"
          value={stats.comingSoon}
          color="amber"
          active={statusFilter === "coming-soon"}
          onClick={() => setStatusFilter("coming-soon")}
        />
        <StatPill
          label="Disabled"
          value={stats.disabled}
          color="red"
          active={statusFilter === "disabled"}
          onClick={() => setStatusFilter("disabled")}
        />
      </div>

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
          placeholder="Search apps..."
          className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
        />
      </div>

      {/* Table */}
      <div className="border border-gray-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                App
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Docker Image
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Memory
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Category
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Status
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-500 text-xs uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredApps.map((app) => (
              <tr
                key={app.app_name}
                className="border-b border-gray-100 last:border-0 hover:bg-gray-50"
              >
                <td className="py-3 px-4">
                  <p className="font-medium text-gray-900">{app.app_name}</p>
                  <p className="text-xs text-gray-500 truncate max-w-[200px]">
                    {app.description}
                  </p>
                </td>
                <td className="py-3 px-4">
                  <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded text-gray-700">
                    {app.docker_image}:{app.image_tag}
                  </code>
                </td>
                <td className="py-3 px-4 text-gray-600">{app.memory_mb} MB</td>
                <td className="py-3 px-4">
                  <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded capitalize">
                    {app.category}
                  </span>
                </td>
                <td className="py-3 px-4">
                  <StatusBadge status={app.status} />
                </td>
                <td className="py-3 px-4">
                  <select
                    value={app.status}
                    onChange={(e) =>
                      handleStatusChange(app.app_name, e.target.value)
                    }
                    className="text-xs border border-gray-200 rounded px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-accent"
                  >
                    <option value="production">Production</option>
                    <option value="coming-soon">Coming Soon</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {filteredApps.length === 0 && (
          <div className="py-12 text-center">
            <Package size={32} className="mx-auto text-gray-300 mb-3" />
            <p className="text-sm text-gray-400">No apps match your filters</p>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    production: "bg-green-50 text-green-700",
    "coming-soon": "bg-amber-50 text-amber-700",
    disabled: "bg-red-50 text-red-700",
  };

  const labels: Record<string, string> = {
    production: "Production",
    "coming-soon": "Coming Soon",
    disabled: "Disabled",
  };

  return (
    <span
      className={`text-xs font-medium px-2 py-0.5 rounded ${styles[status] ?? "bg-gray-100 text-gray-500"}`}
    >
      {labels[status] ?? status}
    </span>
  );
}

function StatPill({
  label,
  value,
  color,
  active,
  onClick,
}: {
  label: string;
  value: number;
  color?: string;
  active: boolean;
  onClick: () => void;
}) {
  const borderColor = active
    ? "border-accent ring-2 ring-accent/20"
    : "border-gray-200 hover:border-gray-300";

  const valueColor =
    color === "green"
      ? "text-green-600"
      : color === "amber"
        ? "text-amber-600"
        : color === "red"
          ? "text-red-600"
          : "text-gray-900";

  return (
    <button
      onClick={onClick}
      className={`border rounded-xl p-4 text-left transition-all ${borderColor}`}
    >
      <p className={`text-2xl font-bold ${valueColor}`}>{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </button>
  );
}
