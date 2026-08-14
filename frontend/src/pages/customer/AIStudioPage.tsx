import { useState, useMemo, useEffect, useCallback } from "react";
import { Search } from "lucide-react";
import { PillButton } from "@/components/ui/PillButton";
import { CategoryFilter } from "@/components/ui/CategoryFilter";
import { AppCard } from "@/components/ui/AppCard";
import { apiClient } from "@/lib/apiClient";
import { API } from "@/lib/constants";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { filterAppsByName, groupByCategory, isAppInstalled } from "@/lib/utils";
import type { CatalogEntry, CatalogResponse } from "@/types/api";

type TabFilter = "live" | "coming-soon";

const AI_STUDIO_CATEGORIES = [
  "All",
  "AI Agents",
  "Chat",
  "Workflows",
  "Development",
  "Research",
  "Marketing",
  "Sales",
  "Creative",
];

interface AIStudioApp {
  name: string;
  icon: string;
  description: string;
  category: string;
  size: string;
  tier: "ai-studio";
  tags: string[];
  status: "available" | "coming-soon" | "installed";
}

export default function AIStudioPage() {
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabFilter>("live");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");

  const apps = useWorkspaceStore((s) => s.apps);

  // Set of installed app names
  const installedSet = useMemo(
    () => new Set(apps.map((app) => app.app_name)),
    [apps],
  );

  const fetchCatalog = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await apiClient.get<CatalogResponse>(API.CATALOG);
      setCatalog(response.apps);
    } catch {
      // Silent failure — show empty state
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  // Map catalog entries to AI Studio apps (filter for AI-studio tier based on memory)
  const aiStudioApps: AIStudioApp[] = useMemo(() => {
    return catalog
      .filter((entry) => entry.memory_mb > 2048)
      .map((entry) => ({
        name: entry.app_name,
        icon: entry.logo_url,
        description: entry.description,
        category: entry.category || "Development",
        size: "~2.5 GB",
        tier: "ai-studio" as const,
        tags: ["Development"],
        status: isAppInstalled(entry.app_name, installedSet)
          ? ("installed" as const)
          : ("available" as const),
      }));
  }, [catalog, installedSet]);

  // Split apps by tab filter
  const liveApps = useMemo(
    () => aiStudioApps.filter((app) => app.status !== "coming-soon"),
    [aiStudioApps],
  );

  const comingSoonApps = useMemo(
    () => aiStudioApps.filter((app) => app.status === "coming-soon"),
    [aiStudioApps],
  );

  const tabApps = activeTab === "live" ? liveApps : comingSoonApps;

  // Apply search filter
  const searchedApps = useMemo(() => {
    if (!searchQuery) return tabApps;
    return filterAppsByName(tabApps, searchQuery) as AIStudioApp[];
  }, [tabApps, searchQuery]);

  // Apply category filter
  const filteredApps = useMemo(() => {
    if (activeCategory === "All") return searchedApps;
    return searchedApps.filter((app) => app.category === activeCategory);
  }, [searchedApps, activeCategory]);

  // Group by category
  const grouped = useMemo(() => groupByCategory(filteredApps), [filteredApps]);

  const handleOpen = (app: AIStudioApp) => {
    const installed = apps.find((a) => a.app_name === app.name);
    if (installed?.subdomain_url) {
      window.open(installed.subdomain_url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div>
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">AI Studio</h1>
        <p className="text-base text-gray-500 mt-1 max-w-2xl">
          Open-source AI studio apps for chat, agents, and generation tools.
          Coming soon on Shoal, installs open when AI Studio launches.
        </p>
      </div>

      {/* Tab pills */}
      <div className="mt-6 flex items-center gap-2">
        <PillButton
          active={activeTab === "live"}
          onClick={() => setActiveTab("live")}
          count={liveApps.length}
        >
          Live on Shoal
        </PillButton>
        <PillButton
          active={activeTab === "coming-soon"}
          onClick={() => setActiveTab("coming-soon")}
          count={comingSoonApps.length}
        >
          Coming soon
        </PillButton>
      </div>

      {/* Search input */}
      <div className="mt-4 relative max-w-md">
        <Search
          size={18}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search AI Studio apps..."
          className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
        />
      </div>

      {/* Category filter */}
      <div className="mt-4">
        <CategoryFilter
          categories={AI_STUDIO_CATEGORIES}
          activeCategory={activeCategory}
          onChange={setActiveCategory}
        />
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="border border-gray-200 rounded-xl p-5 animate-pulse"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-gray-200" />
                <div className="flex-1">
                  <div className="h-4 bg-gray-200 rounded w-3/4" />
                  <div className="h-3 bg-gray-200 rounded w-full mt-2" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* App grid grouped by category */}
      {!isLoading && (
        <div className="mt-6 space-y-8">
          {Object.entries(grouped).map(([category, categoryApps]) => (
            <section key={category}>
              <h2 className="text-base font-semibold text-gray-800 mb-3">
                {category} ({categoryApps.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(categoryApps as AIStudioApp[]).map((app) => (
                  <AppCard
                    key={app.name}
                    app={{
                      name: app.name,
                      icon: app.icon,
                      description: app.description,
                      category: app.category,
                      size: app.size,
                      tier: app.tier,
                      tags: app.tags,
                    }}
                    status={
                      app.status === "installed" ? "installed" : "available"
                    }
                    onOpen={
                      app.status === "installed"
                        ? () => handleOpen(app)
                        : undefined
                    }
                    onDeploy={app.status === "available" ? () => {} : undefined}
                  />
                ))}
              </div>
            </section>
          ))}

          {/* Empty state */}
          {Object.keys(grouped).length === 0 && (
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
        </div>
      )}
    </div>
  );
}
