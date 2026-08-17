import { useState, useMemo, useCallback, useEffect } from "react";
import { Search } from "lucide-react";
import { PillButton } from "@/components/ui/PillButton";
import { CategoryFilter } from "@/components/ui/CategoryFilter";
import { AppCard } from "@/components/ui/AppCard";
import { AppDetailModal } from "@/components/dialogs/AppDetailModal";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { filterAppsByName, groupByCategory } from "@/lib/utils";
import { apiClient } from "@/lib/apiClient";
import { API } from "@/lib/constants";
import type { CatalogEntry, CatalogResponse } from "@/types/api";

// Category options for the Lite catalog
const LITE_CATEGORIES = [
  "All",
  "Sales",
  "Marketing",
  "Analytics",
  "Productivity",
  "Communication",
  "Support",
  "Collaboration",
  "Invoicing",
  "Finance",
  "Files",
  "Monitoring",
  "Automation",
  "Ecomm",
];

/** Map a CatalogEntry to the shape expected by our utils and AppCard */
function catalogToApp(entry: CatalogEntry) {
  return {
    name: entry.app_name,
    icon: entry.logo_url || "",
    description: entry.description,
    category: entry.category.charAt(0).toUpperCase() + entry.category.slice(1),
    size: "~250 MB",
    tier: "lite" as const,
    tags: [entry.category],
    catalogStatus: entry.status,
  };
}

export default function LiteCatalogPage() {
  const apps = useWorkspaceStore((s) => s.apps);
  const deployApp = useWorkspaceStore((s) => s.deployApp);
  const waitForAppReady = useWorkspaceStore((s) => s.waitForAppReady);

  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"installable" | "more">(
    "installable",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedApp, setSelectedApp] = useState<CatalogEntry | null>(null);
  const [activeCategory, setActiveCategory] = useState("All");
  const [deployingApps, setDeployingApps] = useState<
    Record<string, { progress: number }>
  >({});

  // Fetch catalog on mount
  useEffect(() => {
    const fetchCatalog = async () => {
      setIsLoading(true);
      try {
        const response = await apiClient.get<CatalogResponse>(API.CATALOG);
        setCatalog(response.apps);
      } catch {
        // If catalog API fails, use empty array - can be replaced with mock data
        setCatalog([]);
      } finally {
        setIsLoading(false);
      }
    };
    fetchCatalog();
  }, []);

  // Build the set of installed app names
  const installedSet = useMemo(
    () => new Set(apps.map((app) => app.app_name)),
    [apps],
  );

  // Filter catalog to lite-tier apps, exclude disabled
  const liteApps = useMemo(
    () =>
      catalog.filter(
        (entry) => entry.tier === "lite" && entry.status !== "disabled",
      ),
    [catalog],
  );

  // Split into installable (not installed) and more (already installed or coming soon)
  const installableApps = useMemo(
    () => liteApps.filter((entry) => !installedSet.has(entry.app_name)),
    [liteApps, installedSet],
  );

  const installedLiteApps = useMemo(
    () => liteApps.filter((entry) => installedSet.has(entry.app_name)),
    [liteApps, installedSet],
  );

  // Select dataset based on active tab
  const tabApps = activeTab === "installable" ? liteApps : installedLiteApps;

  // Map to our App shape for utility functions
  const appList = useMemo(() => tabApps.map(catalogToApp), [tabApps]);

  // Apply search filter
  const searchFiltered = useMemo(
    () => filterAppsByName(appList, searchQuery),
    [appList, searchQuery],
  );

  // Apply category filter
  const categoryFiltered = useMemo(() => {
    if (activeCategory === "All") return searchFiltered;
    return searchFiltered.filter((app) => app.category === activeCategory);
  }, [searchFiltered, activeCategory]);

  // Group by category for section rendering
  const grouped = useMemo(
    () => groupByCategory(categoryFiltered),
    [categoryFiltered],
  );

  // Handle deploy action
  const handleDeploy = useCallback(
    async (appName: string) => {
      // Ensure workspace is loaded before attempting deploy
      const workspace = useWorkspaceStore.getState().workspace;
      if (!workspace) {
        useNotificationStore.getState().addToast({
          type: "error",
          message: "Workspace not loaded yet. Please wait and try again.",
        });
        return;
      }

      // Start deployment with progress tracking
      setDeployingApps((prev) => ({
        ...prev,
        [appName]: { progress: 10 },
      }));

      try {
        // Simulate progress while deploying
        const progressInterval = setInterval(() => {
          setDeployingApps((prev) => {
            const current = prev[appName];
            if (!current || current.progress >= 90) return prev;
            return {
              ...prev,
              [appName]: { progress: current.progress + 10 },
            };
          });
        }, 2000);

        const instance = await deployApp(appName);
        if (instance) {
          setDeployingApps((prev) => ({
            ...prev,
            [appName]: { progress: 80 },
          }));

          await waitForAppReady(instance.id);
          setDeployingApps((prev) => ({
            ...prev,
            [appName]: { progress: 100 },
          }));

          useNotificationStore.getState().addToast({
            type: "success",
            message: `${appName} deployed successfully!`,
          });
        } else {
          useNotificationStore.getState().addToast({
            type: "error",
            message: `Failed to deploy ${appName}. Please try again.`,
          });
        }

        clearInterval(progressInterval);

        // Remove from deploying state after a short delay
        setTimeout(() => {
          setDeployingApps((prev) => {
            const next = { ...prev };
            delete next[appName];
            return next;
          });
        }, 1500);
      } catch (err) {
        // Remove from deploying on error
        setDeployingApps((prev) => {
          const next = { ...prev };
          delete next[appName];
          return next;
        });
        useNotificationStore.getState().addToast({
          type: "error",
          message:
            err instanceof Error ? err.message : `Failed to deploy ${appName}`,
        });
      }
    },
    [deployApp, waitForAppReady],
  );

  // Handle open action for installed apps
  const handleOpen = useCallback(
    (appName: string) => {
      const installedApp = apps.find((a) => a.app_name === appName);
      if (installedApp?.subdomain_url) {
        window.open(
          installedApp.subdomain_url,
          "_blank",
          "noopener,noreferrer",
        );
      }
    },
    [apps],
  );

  return (
    <div>
      {/* Title section */}
      <h1 className="text-2xl font-bold text-gray-900">Lite apps</h1>
      <p className="text-base text-gray-500 mt-1">
        Certified apps you can install now. Browse More for upcoming titles.
      </p>

      {/* Tab pills */}
      <div className="mt-4 flex items-center gap-2">
        <PillButton
          active={activeTab === "installable"}
          onClick={() => setActiveTab("installable")}
          count={installableApps.length}
        >
          Installable
        </PillButton>
        <PillButton
          active={activeTab === "more"}
          onClick={() => setActiveTab("more")}
          count={installedLiteApps.length}
        >
          More
        </PillButton>
      </div>

      {/* Search input */}
      <div className="mt-4 relative">
        <Search
          size={18}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search Lite weight apps"
          className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
        />
      </div>

      {/* Category filter */}
      <div className="mt-4">
        <CategoryFilter
          categories={LITE_CATEGORIES}
          activeCategory={activeCategory}
          onChange={setActiveCategory}
        />
      </div>

      {/* Showing count */}
      <p className="mt-4 text-sm text-gray-500">
        Showing {categoryFiltered.length} live apps
      </p>

      {/* Loading skeleton */}
      {isLoading && (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="border border-gray-200 rounded-xl p-5 animate-pulse"
            >
              <div className="flex gap-3">
                <div className="w-10 h-10 rounded-lg bg-gray-200" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-200 rounded w-2/3" />
                  <div className="h-3 bg-gray-200 rounded w-full" />
                </div>
              </div>
              <div className="mt-4 h-8 bg-gray-200 rounded w-1/3" />
            </div>
          ))}
        </div>
      )}

      {/* Grouped app sections */}
      {!isLoading &&
        Object.entries(grouped).map(([category, categoryApps]) => (
          <div key={category} className="mt-6">
            <h3 className="text-base font-semibold text-gray-800 mb-3">
              {category} ({categoryApps.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-3">
              {categoryApps.map((app) => {
                const isInstalled = installedSet.has(app.name);
                const isDeploying = deployingApps[app.name];

                let status:
                  | "available"
                  | "installed"
                  | "deploying"
                  | "coming-soon";
                if (isDeploying) {
                  status = "deploying";
                } else if (isInstalled) {
                  status = "installed";
                } else if (app.catalogStatus === "coming-soon") {
                  status = "coming-soon";
                } else {
                  status = "available";
                }

                return (
                  <AppCard
                    key={app.name}
                    app={{
                      name: app.name,
                      icon: app.icon,
                      description: app.description,
                      category: app.category,
                      size: app.size,
                      tier: "lite",
                      tags: [app.category],
                    }}
                    status={status}
                    progress={isDeploying?.progress}
                    onDeploy={() => handleDeploy(app.name)}
                    onOpen={() => handleOpen(app.name)}
                    onNameClick={() => {
                      const entry = catalog.find(
                        (c) => c.app_name === app.name,
                      );
                      if (entry) setSelectedApp(entry);
                    }}
                  />
                );
              })}
            </div>
          </div>
        ))}

      {/* Empty state when no results after filtering */}
      {!isLoading && categoryFiltered.length === 0 && (
        <div className="flex flex-col items-center py-16 text-center">
          <p className="text-lg font-medium text-gray-600">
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

      {/* App Detail Modal */}
      {selectedApp && (
        <AppDetailModal
          app={selectedApp}
          isOpen={true}
          onClose={() => setSelectedApp(null)}
          onDeploy={() => handleDeploy(selectedApp.app_name)}
          isInstalled={installedSet.has(selectedApp.app_name)}
        />
      )}
    </div>
  );
}
