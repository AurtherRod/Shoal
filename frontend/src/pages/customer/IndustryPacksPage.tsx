import { useState, useMemo } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { CategoryFilter } from "@/components/ui/CategoryFilter";

interface IndustryPack {
  id: string;
  name: string;
  icon: string;
  description: string;
  category: string;
  appCount: number;
}

const INDUSTRY_PACKS: IndustryPack[] = [
  {
    id: "founders-pack",
    name: "Founders Pack",
    icon: "🚀",
    description:
      "Everything early-stage founders need — CRM, invoicing, project management, and analytics.",
    category: "Founders",
    appCount: 8,
  },
  {
    id: "commerce-pack",
    name: "Commerce Pack",
    icon: "🛒",
    description:
      "End-to-end commerce stack — storefront, inventory, payments, and shipping.",
    category: "Commerce",
    appCount: 6,
  },
  {
    id: "services-pack",
    name: "Services Pack",
    icon: "🔧",
    description:
      "For agencies and consultancies — proposals, time tracking, client portals, and billing.",
    category: "Services",
    appCount: 7,
  },
  {
    id: "care-pack",
    name: "Care Pack",
    icon: "💚",
    description:
      "Healthcare and wellness practices — scheduling, patient management, and compliance.",
    category: "Care",
    appCount: 5,
  },
  {
    id: "growth-pack",
    name: "Growth Pack",
    icon: "📈",
    description:
      "Scale-up essentials — marketing automation, analytics, A/B testing, and outreach.",
    category: "Founders",
    appCount: 9,
  },
  {
    id: "retail-pack",
    name: "Retail Pack",
    icon: "🏪",
    description:
      "Brick and mortar meets digital — POS, loyalty, inventory sync, and e-commerce.",
    category: "Commerce",
    appCount: 6,
  },
];

const CATEGORIES = ["All", "Founders", "Commerce", "Services", "Care"];

export default function IndustryPacksPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");

  // Filter packs by category and search
  const filteredPacks = useMemo(() => {
    let packs = INDUSTRY_PACKS;

    if (activeCategory !== "All") {
      packs = packs.filter((pack) => pack.category === activeCategory);
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      packs = packs.filter(
        (pack) =>
          pack.name.toLowerCase().includes(query) ||
          pack.description.toLowerCase().includes(query),
      );
    }

    return packs;
  }, [searchQuery, activeCategory]);

  return (
    <div>
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Industry packs</h1>
        <p className="text-base text-gray-500 mt-1 max-w-xl">
          Curated Shoal apps for how you work. Tap a pack for the full lineup —
          fair pricing when they launch.
        </p>
      </div>

      {/* Feature badges row */}
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant="built-by-shoal" />
        <Badge variant="soon" />
        <span className="inline-flex items-center text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded-full">
          Fair pricing at launch
        </span>
      </div>

      {/* Search input */}
      <div className="mt-6 relative">
        <Search
          size={18}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search packs or apps..."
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

      {/* Count indicator */}
      <p className="mt-4 text-sm text-gray-500">
        {filteredPacks.length} of {INDUSTRY_PACKS.length} packs · tap for
        details
      </p>

      {/* 3-column grid of pack cards */}
      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredPacks.map((pack) => (
          <div
            key={pack.id}
            className="border border-card-border rounded-card p-5 bg-white hover:shadow-card transition-shadow duration-200 cursor-pointer"
          >
            {/* Icon + name + Soon badge */}
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-gray-100 flex-shrink-0 flex items-center justify-center text-xl">
                {pack.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-gray-900 truncate">
                    {pack.name}
                  </h3>
                  <Badge variant="soon" />
                </div>
                <p className="text-sm text-gray-500 mt-1 line-clamp-2">
                  {pack.description}
                </p>
              </div>
            </div>

            {/* Bottom row: Built by Shoal + app count */}
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100">
              <Badge variant="built-by-shoal" />
              <span className="text-xs text-gray-400">
                {pack.appCount} apps
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
