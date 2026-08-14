import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Plus, Package } from "lucide-react";
import { PillButton } from "@/components/ui/PillButton";
import { AppCard } from "@/components/ui/AppCard";
import { ConfirmDialog } from "@/components/dialogs/ConfirmDialog";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { computeFilterCounts, filterAppsByName } from "@/lib/utils";
import { ROUTES } from "@/lib/constants";
import type { AppInstance } from "@/types/api";

type FilterTier = "all" | "lite" | "medium" | "ai-studio";

/** Derive tier from memory_limit_mb: ≤512 = lite, ≤2048 = medium, else ai-studio */
function deriveTier(memoryLimitMb: number): "lite" | "medium" | "ai-studio" {
  if (memoryLimitMb <= 512) return "lite";
  if (memoryLimitMb <= 2048) return "medium";
  return "ai-studio";
}

/** Map backend status to AppCard status */
function mapStatus(
  status: AppInstance["status"],
): "running" | "failed" | "deploying" | "available" {
  switch (status) {
    case "running":
      return "running";
    case "error":
      return "failed";
    case "deploying":
      return "deploying";
    default:
      return "available";
  }
}

export default function InstalledAppsPage() {
  const navigate = useNavigate();
  const apps = useWorkspaceStore((s) => s.apps);
  const uninstallApp = useWorkspaceStore((s) => s.uninstallApp);

  const [activeFilter, setActiveFilter] = useState<FilterTier>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AppInstance | null>(null);

  // Derive app instances with tier info
  const appInstances = useMemo(
    () =>
      apps.map((app) => ({
        ...app,
        tier: deriveTier(app.memory_limit_mb),
      })),
    [apps],
  );

  // Compute filter counts
  const counts = useMemo(
    () => computeFilterCounts(appInstances),
    [appInstances],
  );

  // Count running apps
  const liveCount = useMemo(
    () => apps.filter((app) => app.status === "running").length,
    [apps],
  );

  // Apply tier filter
  const tierFiltered = useMemo(() => {
    if (activeFilter === "all") return appInstances;
    return appInstances.filter((app) => app.tier === activeFilter);
  }, [appInstances, activeFilter]);

  // Apply search filter
  const filteredApps = useMemo(() => {
    if (!searchQuery) return tierFiltered;
    // filterAppsByName expects App[] with `name` and `category` fields
    const asAppList = tierFiltered.map((app) => ({
      name: app.app_name,
      category: "",
      _id: app.id,
    }));
    const filtered = filterAppsByName(asAppList, searchQuery);
    const matchedIds = new Set(filtered.map((f) => f._id as string));
    return tierFiltered.filter((app) => matchedIds.has(app.id));
  }, [tierFiltered, searchQuery]);

  const handleDelete = (app: AppInstance) => {
    setDeleteTarget(app);
  };

  const confirmDelete = async () => {
    if (deleteTarget) {
      await uninstallApp(deleteTarget.id);
      setDeleteTarget(null);
    }
  };

  const handleOpen = (app: AppInstance) => {
    if (app.subdomain_url) {
      window.open(app.subdomain_url, "_blank", "noopener,noreferrer");
    }
  };

  // Empty state
  if (apps.length === 0) {
    return (
      <div className="flex flex-col items-center py-16 text-center">
        <Package size={48} className="text-gray-300" />
        <p className="text-lg font-medium text-gray-600 mt-4">
          No apps installed yet
        </p>
        <button
          onClick={() => navigate(ROUTES.LITE_CATALOG)}
          className="mt-4 bg-accent text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-accent-hover transition-colors"
        >
          Install your first app
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Header section */}
      <div className="flex justify-between items-start">
        {/* Left: title and subtitle */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Installed apps</h1>
          <p className="text-base text-gray-500 mt-1 max-w-xl">
            Every Lite, Medium, and AI Studio app on your dedicated server —
            open, manage, or uninstall.
          </p>
        </div>

        {/* Right: + Add apps button */}
        <button
          onClick={() => navigate(ROUTES.LITE_CATALOG)}
          className="bg-accent text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 hover:bg-accent-hover transition-colors"
        >
          <Plus size={16} />
          Add apps
        </button>
      </div>

      {/* Filter tabs row */}
      <div className="mt-6 flex items-center gap-2">
        <PillButton
          active={activeFilter === "all"}
          onClick={() => setActiveFilter("all")}
          count={counts.all}
        >
          All
        </PillButton>
        <PillButton
          active={activeFilter === "lite"}
          onClick={() => setActiveFilter("lite")}
          count={counts.lite}
        >
          Lite
        </PillButton>
        <PillButton
          active={activeFilter === "medium"}
          onClick={() => setActiveFilter("medium")}
          count={counts.medium}
        >
          Medium
        </PillButton>
        <PillButton
          active={activeFilter === "ai-studio"}
          onClick={() => setActiveFilter("ai-studio")}
          count={counts.aiStudio}
        >
          AI Studio
        </PillButton>

        {/* Live indicator */}
        {liveCount > 0 && (
          <span className="ml-3 text-sm text-green-600 font-medium">
            {liveCount} live
          </span>
        )}
      </div>

      {/* Search area */}
      <div className="mt-4 flex items-center gap-4">
        <div className="flex-1 relative">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search apps..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
          />
        </div>
        <button
          onClick={() => navigate(ROUTES.LITE_CATALOG)}
          className="text-sm text-accent hover:underline whitespace-nowrap"
        >
          Browse more
        </button>
      </div>

      {/* App grid */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredApps.map((app) => (
          <AppCard
            key={app.id}
            app={{
              name: app.app_name,
              icon: "",
              description: "",
              category: "",
              tier: app.tier,
              subdomainUrl: app.subdomain_url,
            }}
            status={mapStatus(app.status)}
            onOpen={() => handleOpen(app)}
            onDelete={() => handleDelete(app)}
            onRetry={() => {
              /* retry logic handled by workspace store */
            }}
          />
        ))}
      </div>

      {/* No results after filtering */}
      {filteredApps.length === 0 && apps.length > 0 && (
        <div className="flex flex-col items-center py-16 text-center">
          <Package size={48} className="text-gray-300" />
          <p className="text-lg font-medium text-gray-600 mt-4">
            No apps match your filters
          </p>
          <button
            onClick={() => {
              setActiveFilter("all");
              setSearchQuery("");
            }}
            className="mt-4 text-sm text-accent hover:underline"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* Confirm delete dialog */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Uninstall app"
        message={
          deleteTarget
            ? `Are you sure you want to uninstall "${deleteTarget.app_name}"? This action cannot be undone.`
            : ""
        }
        confirmLabel="Uninstall"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
