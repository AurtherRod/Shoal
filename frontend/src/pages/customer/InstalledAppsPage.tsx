import { useState, useMemo, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Plus, Package } from "lucide-react";
import { PillButton } from "@/components/ui/PillButton";
import { AppCard } from "@/components/ui/AppCard";
import { ConfirmDialog } from "@/components/dialogs/ConfirmDialog";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { computeFilterCounts, filterAppsByName } from "@/lib/utils";
import { ROUTES, API } from "@/lib/constants";
import { apiClient } from "@/lib/apiClient";
import type { AppInstance, CatalogEntry, CatalogResponse } from "@/types/api";

type FilterTier = "all" | "lite" | "medium" | "ai-studio";

/** Derive tier from memory_limit_mb */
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
  const restartApp = useWorkspaceStore((s) => s.restartApp);
  const addToast = useNotificationStore((s) => s.addToast);

  const [activeFilter, setActiveFilter] = useState<FilterTier>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AppInstance | null>(null);
  const [catalogMap, setCatalogMap] = useState<Record<string, CatalogEntry>>(
    {},
  );

  // Fetch catalog to enrich app cards with descriptions/categories
  const fetchCatalog = useCallback(async () => {
    try {
      const response = await apiClient.get<CatalogResponse>(API.CATALOG);
      const map: Record<string, CatalogEntry> = {};
      for (const entry of response.apps) {
        map[entry.app_name] = entry;
      }
      setCatalogMap(map);
    } catch {
      // Non-critical — cards will just show without descriptions
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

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
    const asAppList = tierFiltered.map((app) => ({
      name: app.app_name,
      category: "",
      _original: app,
    }));
    const filtered = filterAppsByName(asAppList, searchQuery);
    const matchedNames = new Set(filtered.map((f) => f.name));
    return tierFiltered.filter((app) => matchedNames.has(app.app_name));
  }, [tierFiltered, searchQuery]);

  // Group filtered apps by tier for section rendering
  const groupedByTier = useMemo(() => {
    const groups: Record<string, typeof filteredApps> = {};
    for (const app of filteredApps) {
      const tier = app.tier;
      if (!groups[tier]) groups[tier] = [];
      groups[tier].push(app);
    }
    return groups;
  }, [filteredApps]);

  const tierOrder: Array<{ key: string; label: string }> = [
    { key: "lite", label: "Lite" },
    { key: "medium", label: "Medium" },
    { key: "ai-studio", label: "AI Studio" },
  ];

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

  const handleRetry = async (app: AppInstance) => {
    try {
      await restartApp(app.id);
      addToast({ type: "success", message: `Retrying ${app.app_name}...` });
    } catch {
      addToast({ type: "error", message: `Failed to retry ${app.app_name}` });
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
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Installed apps</h1>
          <p className="text-base text-gray-500 mt-1 max-w-xl">
            Every Lite, Medium, and AI Studio app on your dedicated server —
            open, manage, or uninstall.
          </p>
        </div>

        {/* Top-right tier buttons + Add apps */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={() => setActiveFilter("lite")}
            className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${activeFilter === "lite" ? "border-accent text-accent bg-accent/5" : "border-gray-200 text-gray-600 hover:border-gray-300"}`}
          >
            Lite
          </button>
          <button
            onClick={() => setActiveFilter("medium")}
            className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${activeFilter === "medium" ? "border-accent text-accent bg-accent/5" : "border-gray-200 text-gray-600 hover:border-gray-300"}`}
          >
            Medium
          </button>
          <button
            onClick={() => setActiveFilter("ai-studio")}
            className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${activeFilter === "ai-studio" ? "border-accent text-accent bg-accent/5" : "border-gray-200 text-gray-600 hover:border-gray-300"}`}
          >
            AI Studio
          </button>
          <button
            onClick={() => navigate(ROUTES.LITE_CATALOG)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
          >
            <Plus size={14} />
            Add apps
          </button>
        </div>
      </div>

      {/* Filter pills row */}
      <div className="mt-5 flex items-center gap-2">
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

        {liveCount > 0 && (
          <span className="ml-2 text-sm text-green-600 font-medium">
            {liveCount} live
          </span>
        )}
      </div>

      {/* Search + Browse more */}
      <div className="mt-4 flex items-center gap-4">
        <div className="flex-1 relative max-w-sm">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter installed apps..."
            className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
          />
        </div>
        <button
          onClick={() => navigate(ROUTES.LITE_CATALOG)}
          className="text-sm text-accent hover:underline whitespace-nowrap"
        >
          Browse more
        </button>
      </div>

      {/* Grouped app sections */}
      <div className="mt-6 space-y-8">
        {tierOrder.map(({ key, label }) => {
          const tierApps = groupedByTier[key];
          if (!tierApps || tierApps.length === 0) return null;

          return (
            <section key={key}>
              {/* Section header */}
              <div className="flex items-center gap-2 mb-4">
                <h2 className="text-lg font-semibold text-gray-900">{label}</h2>
                <span className="text-sm text-gray-400">{tierApps.length}</span>
              </div>

              {/* 2-column grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {tierApps.map((app) => {
                  const catalogEntry = catalogMap[app.app_name];
                  return (
                    <AppCard
                      key={app.id}
                      app={{
                        name: app.app_name,
                        icon: catalogEntry?.logo_url || "",
                        description: catalogEntry?.description || "",
                        category: catalogEntry?.category || "",
                        tier: app.tier,
                        subdomainUrl: app.subdomain_url,
                      }}
                      status={mapStatus(app.status)}
                      onOpen={() => handleOpen(app)}
                      onRetry={() => handleRetry(app)}
                      onDelete={() => handleDelete(app)}
                      onSettings={() => {
                        if (app.subdomain_url) {
                          window.open(
                            app.subdomain_url,
                            "_blank",
                            "noopener,noreferrer",
                          );
                        }
                      }}
                      onPin={() => {
                        addToast({
                          type: "success",
                          message: `${app.app_name} pinned to Quick Open`,
                        });
                      }}
                    />
                  );
                })}
              </div>
            </section>
          );
        })}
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
