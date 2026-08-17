import { useState, useEffect, useCallback, useMemo } from "react";
import { Search, Package, Plus, Trash2, X } from "lucide-react";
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
  const [showAddForm, setShowAddForm] = useState(false);
  const addToast = useNotificationStore((s) => s.addToast);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.get<{ apps: CatalogEntry[] }>(
        "/api/admin/catalog",
      );
      setApps(response.apps);
    } catch {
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

  const handleDelete = async (appName: string) => {
    if (
      !window.confirm(
        `Delete "${appName}" from catalog? This cannot be undone.`,
      )
    )
      return;
    try {
      await apiClient.delete(`/api/admin/catalog/${appName}`);
      setApps((prev) => prev.filter((a) => a.app_name !== appName));
      addToast({ type: "success", message: `${appName} deleted from catalog` });
    } catch (err) {
      addToast({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Failed to delete. App may have active instances.",
      });
    }
  };

  const handleAdd = async (data: AddFormData) => {
    try {
      await apiClient.post("/api/admin/catalog", data);
      addToast({
        type: "success",
        message: `${data.app_name} added to catalog`,
      });
      setShowAddForm(false);
      fetchCatalog();
    } catch (err) {
      addToast({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to add app",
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
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            App Catalog Management
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {apps.length} apps in catalog
          </p>
        </div>
        <button
          onClick={() => setShowAddForm(true)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
        >
          <Plus size={16} />
          Add App
        </button>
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
                Tier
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
                  <span
                    className={`text-xs font-medium px-2 py-0.5 rounded ${
                      app.tier === "lite"
                        ? "bg-green-50 text-green-700"
                        : app.tier === "medium"
                          ? "bg-blue-50 text-blue-700"
                          : "bg-purple-50 text-purple-700"
                    }`}
                  >
                    {app.tier === "ai-studio" ? "AI Studio" : app.tier}
                  </span>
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
                <td className="py-3 px-4">
                  <button
                    onClick={() => handleDelete(app.app_name)}
                    className="p-1.5 text-gray-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                    title="Delete from catalog"
                  >
                    <Trash2 size={14} />
                  </button>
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

      {/* Add App Modal */}
      {showAddForm && (
        <AddAppModal
          onClose={() => setShowAddForm(false)}
          onSubmit={handleAdd}
        />
      )}
    </div>
  );
}

// --- Add App Modal ---

interface AddFormData {
  app_name: string;
  description: string;
  memory_mb: number;
  docker_image: string;
  image_tag: string;
  category: string;
  status: string;
  tier: string;
}

function AddAppModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (data: AddFormData) => void;
}) {
  const [form, setForm] = useState<AddFormData>({
    app_name: "",
    description: "",
    memory_mb: 256,
    docker_image: "",
    image_tag: "latest",
    category: "utility",
    status: "production",
    tier: "lite",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.app_name || !form.docker_image) return;
    onSubmit(form);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-2xl p-6 max-w-lg w-full mx-4 shadow-xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-semibold text-gray-900">
            Add App to Catalog
          </h2>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="App Name (slug)" required>
            <input
              type="text"
              value={form.app_name}
              onChange={(e) => setForm({ ...form, app_name: e.target.value })}
              placeholder="my-app"
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </Field>

          <Field label="Description" required>
            <input
              type="text"
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
              placeholder="Short description of the app"
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Docker Image" required>
              <input
                type="text"
                value={form.docker_image}
                onChange={(e) =>
                  setForm({ ...form, docker_image: e.target.value })
                }
                placeholder="org/image"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </Field>
            <Field label="Image Tag">
              <input
                type="text"
                value={form.image_tag}
                onChange={(e) =>
                  setForm({ ...form, image_tag: e.target.value })
                }
                placeholder="latest"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </Field>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <Field label="Memory (MB)">
              <input
                type="number"
                value={form.memory_mb}
                onChange={(e) =>
                  setForm({
                    ...form,
                    memory_mb: parseInt(e.target.value) || 256,
                  })
                }
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </Field>
            <Field label="Category">
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="utility"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </Field>
            <Field label="Status">
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="production">Production</option>
                <option value="coming-soon">Coming Soon</option>
                <option value="disabled">Disabled</option>
              </select>
            </Field>
            <Field label="Tier">
              <select
                value={form.tier}
                onChange={(e) => setForm({ ...form, tier: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="lite">Lite</option>
                <option value="medium">Medium</option>
                <option value="ai-studio">AI Studio</option>
              </select>
            </Field>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!form.app_name || !form.docker_image}
              className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Add to Catalog
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
    </div>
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
