import { useEffect } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import {
  MessageSquare,
  Package,
  Layers,
  Box,
  Sparkles,
  ArrowUpRight,
  Settings,
  Plus,
  Boxes,
  LayoutGrid,
  BarChart3,
} from "lucide-react";
import { ROUTES } from "@/lib/constants";
import { Badge } from "@/components/ui/Badge";
import { useWorkspaceStore } from "@/stores/workspaceStore";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SidebarNavItem {
  label: string;
  path?: string;
  externalUrl?: string;
  icon: React.ReactNode;
  badge?:
    | { type: "count"; value: number }
    | { type: "soon" }
    | { type: "external" };
}

interface SidebarSection {
  title: string;
  subHeader?: string;
  items: SidebarNavItem[];
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { apps } = useWorkspaceStore();

  const installedCount = apps.length;
  const liteCount = apps.filter(
    (a) => a.memory_limit_mb && a.memory_limit_mb <= 512,
  ).length;
  const mediumCount = apps.filter(
    (a) => a.memory_limit_mb && a.memory_limit_mb > 512,
  ).length;

  // Auto-close on route navigation (mobile)
  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

  const sections: SidebarSection[] = [
    {
      title: "PRODUCT",
      items: [
        {
          label: "Chat",
          path: ROUTES.NEW,
          icon: <MessageSquare size={20} />,
        },
        {
          label: "Installed apps",
          path: ROUTES.INSTALLED,
          icon: <Package size={20} />,
          badge:
            installedCount > 0
              ? { type: "count", value: installedCount }
              : undefined,
        },
        {
          label: "Analytics",
          path: "/analytics",
          icon: <BarChart3 size={20} />,
        },
      ],
    },
    {
      title: "APPS",
      subHeader: "OPEN-SOURCE APPS",
      items: [
        {
          label: "Shoal apps",
          path: ROUTES.SHOAL_APPS,
          icon: <Sparkles size={20} />,
          badge: { type: "soon" },
        },
      ],
    },
    {
      title: "BY SHOAL",
      items: [
        {
          label: "Industry packs",
          path: ROUTES.INDUSTRY_PACKS,
          icon: <Boxes size={20} />,
          badge: { type: "soon" },
        },
      ],
    },
    {
      title: "QUICK OPEN",
      items: apps
        .filter((a) => a.status === "running" && a.subdomain_url)
        .map((a) => ({
          label: a.app_name,
          externalUrl: a.subdomain_url!,
          icon: <LayoutGrid size={20} />,
          badge: { type: "external" as const },
        })),
    },
  ];

  // Open-source apps sub-section items
  const openSourceItems: SidebarNavItem[] = [
    {
      label: "Lite apps",
      path: ROUTES.LITE_CATALOG,
      icon: <Box size={20} />,
      badge: liteCount > 0 ? { type: "count", value: liteCount } : undefined,
    },
    {
      label: "Medium apps",
      path: ROUTES.MEDIUM_CATALOG,
      icon: <Layers size={20} />,
      badge:
        mediumCount > 0 ? { type: "count", value: mediumCount } : undefined,
    },
  ];

  return (
    <>
      {/* Mobile overlay backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar panel */}
      <aside
        className={`
          fixed top-0 left-0 z-40 h-full w-sidebar-w
          flex flex-col bg-white border-r border-gray-200
          transition-transform duration-300 ease-in-out
          md:translate-x-0 md:z-30
          ${isOpen ? "translate-x-0" : "-translate-x-full"}
        `}
      >
        {/* Branding */}
        <div className="flex items-center gap-2 px-5 pt-6 pb-4">
          <span className="text-gray-900 font-semibold text-lg tracking-tight">
            SHOALAI
          </span>
        </div>

        {/* New chat button */}
        <div className="px-4 pb-4">
          <button
            onClick={() => navigate(ROUTES.NEW)}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-sm font-medium transition-colors"
          >
            <Plus size={18} />
            <span>New chat</span>
          </button>
        </div>

        {/* Navigation sections */}
        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {sections.map((section) => (
            <div key={section.title} className="mb-4">
              {/* Section header */}
              <p className="px-3 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-gray-400">
                {section.title}
              </p>

              {/* Section items */}
              {section.items.map((item) => (
                <NavItem key={item.label} item={item} />
              ))}

              {/* APPS section special handling for sub-header + open-source items */}
              {section.title === "APPS" && (
                <>
                  {/* Sub-header */}
                  <p className="px-3 mt-3 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-gray-400">
                    {section.subHeader}
                  </p>
                  {openSourceItems.map((item) => (
                    <NavItem key={item.label + "-oss"} item={item} />
                  ))}
                </>
              )}

              {/* AI Studio link after APPS section */}
              {section.title === "APPS" && (
                <div className="mt-2">
                  <NavItem
                    item={{
                      label: "AI Studio",
                      path: ROUTES.AI_STUDIO,
                      icon: <Sparkles size={20} />,
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </nav>

        {/* Settings + Admin at bottom */}
        <div className="px-3 py-3 border-t border-gray-200 space-y-1">
          <NavLink
            to={ROUTES.SETTINGS}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? "bg-gray-100 text-gray-900 font-medium"
                  : "text-gray-600 hover:bg-gray-50"
              }`
            }
          >
            <Settings size={20} />
            <span>Settings</span>
          </NavLink>
          <NavLink
            to={ROUTES.ADMIN}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? "bg-gray-100 text-gray-900 font-medium"
                  : "text-gray-600 hover:bg-gray-50"
              }`
            }
          >
            <Settings size={20} />
            <span>Admin</span>
          </NavLink>
        </div>
      </aside>
    </>
  );
}

/** Individual nav item (internal link or external link) */
function NavItem({ item }: { item: SidebarNavItem }) {
  if (item.externalUrl) {
    return (
      <button
        onClick={() => window.open(item.externalUrl, "_blank")}
        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-md text-sm text-gray-600 hover:bg-gray-50 transition-colors"
      >
        <span className="text-gray-400">{item.icon}</span>
        <span className="flex-1 text-left">{item.label}</span>
        <ArrowUpRight size={14} className="text-gray-400" />
      </button>
    );
  }

  return (
    <NavLink
      to={item.path!}
      end={item.path === ROUTES.NEW}
      className={({ isActive }) =>
        `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
          isActive
            ? "bg-gray-100 text-gray-900 font-medium"
            : "text-gray-600 hover:bg-gray-50"
        }`
      }
    >
      <span className="text-gray-400">{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.badge?.type === "count" && (
        <Badge variant="count" value={item.badge.value} />
      )}
      {item.badge?.type === "soon" && <Badge variant="soon" />}
    </NavLink>
  );
}
