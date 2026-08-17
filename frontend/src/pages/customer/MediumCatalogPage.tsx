import { useEffect, useState, useMemo, useCallback } from "react";
import { Search, Package } from "lucide-react";
import { AppCard } from "@/components/ui/AppCard";
import { CategoryFilter } from "@/components/ui/CategoryFilter";
import { apiClient } from "@/lib/apiClient";
import { API } from "@/lib/constants";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { groupByCategory, filterAppsByName, isAppInstalled } from "@/lib/utils";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import type { CatalogEntry, CatalogResponse } from "@/types/api";

const CATEGORIES = [
  "All",
  "Sales",
  "Marketing",
  "Analytics",
  "Automation",
  "Support",
  "Productivity",
  "Communication",
  "Finance",
  "Internal tools",
  "Design",
  "Operations",
  "Ecomm",
];

export default function MediumCatalogPage() {
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");

  const apps = useWorkspaceStore((s) => s.apps);
  const workspace = useWorkspaceStore((s) => s.workspace);
  const deployApp = useWorkspaceStore((s) => s.deployApp);
  const addToast = useNotificationStore((s) => s.addToast);

  const fetchCatalog = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiClient.get<CatalogResponse>(API.CATALOG);
      setCatalog(response.apps);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalog");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  // Filter catalog entries to medium tier (memory > 512 MB and <= 2048 MB), exclude disabled
  const mediumApps = useMemo(
    () =>
      catalog.filter(
        (app) =>
          app.memory_mb > 512 &&
          app.memory_mb <= 2048 &&
          app.status !== "disabled",
      ),
    [catalog],
  );

  // Set of installed app names for quick lookup
  const installedSet = useMemo(
    () => new Set(apps.map((app) => app.app_name)),
    [apps],
  );

  // Apply search filter
  const searchFiltered = useMemo(() => {
    if (!searchQuery) return mediumApps;
    const asAppList = mediumApps.map((app) => ({
      name: app.app_name,
      category: app.category,
    }));
    const filtered = filterAppsByName(asAppList, searchQuery);
    const matchedNames = new Set(filtered.map((f) => f.name));
    return mediumApps.filter((app) => matchedNames.has(app.app_name));
  }, [mediumApps, searchQuery]);

  // Apply category filter
  const categoryFiltered = useMemo(() => {
    if (activeCategory === "All") return searchFiltered;
    return searchFiltered.filter(
      (app) => app.category.toLowerCase() === activeCategory.toLowerCase(),
    );
  }, [searchFiltered, activeCategory]);

  // Group by category
  const grouped = useMemo(() => {
    const asAppList = categoryFiltered.map((app) => ({
      name: app.app_name,
      category: app.category,
      _original: app,
    }));
    return groupByCategory(asAppList) as Record<
      string,
      Array<{ name: string; category: string; _original: CatalogEntry }>
    >;
  }, [categoryFiltered]);

  // Count live/installed medium apps
  const liveCount = useMemo(
    () =>
      apps.filter(
        (app) =>
          app.status === "running" &&
          app.memory_limit_mb > 512 &&
          app.memory_limit_mb <= 2048,
      ).length,
    [apps],
  );

  const handleDeploy = async (appName: string) => {
    if (!workspace) {
      addToast({
        type: "error",
        message: "Workspace not loaded yet. Please wait and try again.",
      });
      return;
    }
    try {
      await deployApp(appName);
      addToast({ type: "success", message: `${appName} deployment started` });
    } catch (err) {
      addToast({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to deploy app",
      });
    }
  };

  const handleOpen = (app: CatalogEntry) => {
    const installedApp = apps.find((a) => a.app_name === app.app_name);
    if (installedApp?.subdomain_url) {
      window.open(installedApp.subdomain_url, "_blank", "noopener,noreferrer");
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">Medium apps</h1>
        <LoadingState variant="skeleton" count={6} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">Medium apps</h1>
        <ErrorState message={error} onRetry={fetchCatalog} />
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <h1 className="text-2xl font-bold text-gray-900">Medium apps</h1>
      <p className="text-base text-gray-500 mt-1 max-w-2xl">
        Certified Medium apps you can install now — ~1 GB RAM each.
      </p>

      {/* Search input */}
      <div className="mt-5 relative max-w-sm">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search Medium apps"
          className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
        />
      </div>

      {/* Category filter */}
      <div className="mt-4">
        <CategoryFilter
          categories={CATEGORIES}
          activeCategory={activeCategory}
          onChange={setActiveCategory}
        />
      </div>

      {/* Counts */}
      <div className="mt-4 flex items-center gap-4 text-sm">
        <span className="text-gray-500">{categoryFiltered.length} apps</span>
        {liveCount > 0 && (
          <span className="text-green-600 font-medium">{liveCount} live</span>
        )}
      </div>

      {/* Grouped app grid */}
      <div className="mt-6 space-y-8">
        {Object.entries(grouped).length === 0 && (
          <div className="flex flex-col items-center py-16 text-center">
            <Package size={48} className="text-gray-300" />
            <p className="text-lg font-medium text-gray-600 mt-4">
              No apps match your filters
            </p>
            <button
              onClick={() => {
                setActiveCategory("All");
                setSearchQuery("");
              }}
              className="mt-4 text-sm text-accent hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

        {Object.entries(grouped).map(([category, appsInCategory]) => (
          <div key={category}>
            <h2 className="text-base font-semibold text-gray-800 mb-3">
              {category} ({appsInCategory.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {appsInCategory.map((app) => {
                const original = app._original;
                const installed = isAppInstalled(
                  original.app_name,
                  installedSet,
                );

                return (
                  <AppCard
                    key={original.app_name}
                    app={{
                      name: original.app_name,
                      icon: original.logo_url || "",
                      description: original.description,
                      category: original.category,
                      size: "~1.5 GB",
                      tier: "medium",
                      tags: [original.category],
                    }}
                    status={
                      installed
                        ? "installed"
                        : original.status === "coming-soon"
                          ? "coming-soon"
                          : "available"
                    }
                    onDeploy={() => handleDeploy(original.app_name)}
                    onOpen={() => handleOpen(original)}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
