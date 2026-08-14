import { useState, useMemo } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { CategoryFilter } from "@/components/ui/CategoryFilter";
import { AppCard } from "@/components/ui/AppCard";
import { filterAppsByName, groupByCategory } from "@/lib/utils";

// Static mock data for upcoming first-party Shoal apps
const SHOAL_APPS = [
  {
    name: "Shoal CRM",
    icon: "",
    description: "Customer relationship manager built for modern sales teams.",
    category: "Sales",
    tier: "medium" as const,
    tags: ["Built by Shoal", "Sales"],
  },
  {
    name: "Shoal Campaigns",
    icon: "",
    description: "Email and SMS marketing campaigns with AI-powered copy.",
    category: "Marketing",
    tier: "medium" as const,
    tags: ["Built by Shoal", "Marketing"],
  },
  {
    name: "Shoal Forms",
    icon: "",
    description: "Drag-and-drop form builder for lead capture and surveys.",
    category: "Marketing",
    tier: "lite" as const,
    tags: ["Built by Shoal", "Marketing"],
  },
  {
    name: "Shoal Fundraise",
    icon: "",
    description: "Fundraising and investor relations platform for startups.",
    category: "Fundraising",
    tier: "medium" as const,
    tags: ["Built by Shoal", "Fundraising"],
  },
  {
    name: "Shoal Projects",
    icon: "",
    description: "Project management with boards, timelines, and team views.",
    category: "Projects",
    tier: "medium" as const,
    tags: ["Built by Shoal", "Projects"],
  },
  {
    name: "Shoal Tasks",
    icon: "",
    description: "Lightweight task tracker for individuals and small teams.",
    category: "Projects",
    tier: "lite" as const,
    tags: ["Built by Shoal", "Projects"],
  },
  {
    name: "Shoal People",
    icon: "",
    description: "HR and people management — onboarding, time-off, reviews.",
    category: "People",
    tier: "medium" as const,
    tags: ["Built by Shoal", "People"],
  },
  {
    name: "Shoal Contracts",
    icon: "",
    description: "Contract drafting, e-signatures, and legal document storage.",
    category: "Legal",
    tier: "medium" as const,
    tags: ["Built by Shoal", "Legal"],
  },
  {
    name: "Shoal Books",
    icon: "",
    description: "Accounting and bookkeeping for small businesses.",
    category: "Finance",
    tier: "medium" as const,
    tags: ["Built by Shoal", "Finance"],
  },
  {
    name: "Shoal Invoices",
    icon: "",
    description: "Simple invoice creation, tracking, and payment links.",
    category: "Finance",
    tier: "lite" as const,
    tags: ["Built by Shoal", "Finance"],
  },
  {
    name: "Shoal Copilot",
    icon: "",
    description: "AI assistant that connects to all your Shoal apps.",
    category: "AI",
    tier: "ai-studio" as const,
    tags: ["Built by Shoal", "AI"],
  },
  {
    name: "Shoal Automate",
    icon: "",
    description: "AI-powered workflow automation across your app stack.",
    category: "AI",
    tier: "ai-studio" as const,
    tags: ["Built by Shoal", "AI"],
  },
  {
    name: "Shoal Links",
    icon: "",
    description: "URL shortener and link analytics for marketing teams.",
    category: "Utilities",
    tier: "lite" as const,
    tags: ["Built by Shoal", "Utilities"],
  },
  {
    name: "Shoal Files",
    icon: "",
    description: "Team file storage with sharing, versioning, and search.",
    category: "Utilities",
    tier: "medium" as const,
    tags: ["Built by Shoal", "Utilities"],
  },
];

const CATEGORIES = [
  "All",
  "Marketing",
  "Sales",
  "Fundraising",
  "Projects",
  "People",
  "Legal",
  "Finance",
  "AI",
  "Utilities",
];

export default function ShoalAppsPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");

  // Filter by category
  const categoryFiltered = useMemo(() => {
    if (activeCategory === "All") return SHOAL_APPS;
    return SHOAL_APPS.filter((app) => app.category === activeCategory);
  }, [activeCategory]);

  // Filter by search
  const filteredApps = useMemo(() => {
    if (!searchQuery) return categoryFiltered;
    return filterAppsByName(categoryFiltered, searchQuery);
  }, [categoryFiltered, searchQuery]);

  // Group by category for section headers
  const grouped = useMemo(() => groupByCategory(filteredApps), [filteredApps]);

  return (
    <div>
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Shoal apps</h1>
        <p className="text-base text-gray-500 mt-1 max-w-2xl">
          First-party business software built by Shoal across marketing, sales,
          fundraising, projects, HR, legal, finance, AI, and utilities. Fair
          pricing, a fraction of the usual stack. Many Coming soon.
        </p>
      </div>

      {/* Feature badges row */}
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant="built-by-shoal" />
        <span className="text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded-full">
          Fair pricing
        </span>
        <span className="text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded-full">
          Fraction of enterprise cost
        </span>
        <span className="text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded-full">
          AI connected
        </span>
      </div>

      {/* Search input */}
      <div className="mt-6 relative max-w-sm">
        <Search
          size={18}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search Shoal apps..."
          className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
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

      {/* Grouped app cards */}
      <div className="mt-6 space-y-8">
        {Object.entries(grouped).map(([category, apps]) => (
          <section key={category}>
            <h2 className="text-base font-semibold text-gray-900 mb-3">
              {category} ({apps.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {apps.map((app) => (
                <AppCard
                  key={app.name}
                  app={{
                    name: app.name,
                    icon: app.icon,
                    description: app.description,
                    category: app.category,
                    tier: app.tier,
                    tags: app.tags,
                  }}
                  status="coming-soon"
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* No results */}
      {filteredApps.length === 0 && (
        <div className="flex flex-col items-center py-16 text-center">
          <p className="text-lg font-medium text-gray-600">
            No apps match your search
          </p>
          <button
            onClick={() => {
              setSearchQuery("");
              setActiveCategory("All");
            }}
            className="mt-4 text-sm text-accent hover:underline"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
