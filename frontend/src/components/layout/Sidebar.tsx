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

// External links
const EXTERNAL_LINKS = {
  OPENCAP: "https://opencap.co",
  POSTIZ: "https://postiz.com",
};

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { apps } = useWorkspaceStore();

  const installedCount = apps.length;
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
      items: [
        {
          label: "OpenCap",
          externalUrl: EXTERNAL_LINKS.OPENCAP,
          icon: <LayoutGrid size={20} />,
          badge: { type: "external" },
        },
        {
          label: "Postiz",
          externalUrl: EXTERNAL_LINKS.POSTIZ,
          icon: <LayoutGrid size={20} />,
          badge: { type: "external" },
        },
      ],
    },
  ];

  // Open-source apps sub-section items
  const openSourceItems: SidebarNavItem[] = [
    {
      label: "Lite apps",
      path: ROUTES.LITE_CATALOG,
      icon: <Box size={20} />,
    },
    {
      label: "Medium apps",
      path: ROUTES.MEDIUM_CATALOG,
      icon: <Layers size={20} />,
      badge:
        mediumCount > 0 ? { type: "count", value: mediumCount } : undefined,
    },
    {
      label: "Postiz",
      externalUrl: EXTERNAL_LINKS.POSTIZ,
      icon: <LayoutGrid size={20} />,
      badge: { type: "external" },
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
        style={{ backgroundColor: "#0f0a1e" }}
        className={`
          fixed top-0 left-0 z-40 h-full w-sidebar-w
          flex flex-col
          transition-transform duration-300 ease-in-out
          md:translate-x-0 md:z-30
          ${isOpen ? "translate-x-0" : "-translate-x-full"}
        `}
      >
        {/* Branding */}
        <div className="flex items-center gap-2 px-5 pt-6 pb-4">
          <img
            src="/shoal-logo.png"
            alt="Shoal"
            className="h-6 w-auto object-contain"
          />
          <span className="text-white font-semibold text-base tracking-tight">
            SHOAL.AI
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
              <p className="px-3 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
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
                  <p className="px-3 mt-3 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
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

        {/* Settings at bottom */}
        <div className="px-3 py-3 border-t border-sidebar-border">
          <NavLink
            to={ROUTES.SETTINGS}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? "bg-sidebar-active-bg text-white"
                  : "text-sidebar-text hover:bg-sidebar-active-bg/50"
              }`
            }
          >
            <Settings size={20} />
            <span>Settings</span>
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
        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-md text-sm text-sidebar-text hover:bg-sidebar-active-bg/50 transition-colors"
      >
        <span className="text-sidebar-muted">{item.icon}</span>
        <span className="flex-1 text-left">{item.label}</span>
        <ArrowUpRight size={14} className="text-sidebar-muted" />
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
            ? "bg-sidebar-active-bg text-white"
            : "text-sidebar-text hover:bg-sidebar-active-bg/50"
        }`
      }
    >
      <span className="text-sidebar-muted">{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.badge?.type === "count" && (
        <Badge variant="count" value={item.badge.value} />
      )}
      {item.badge?.type === "soon" && <Badge variant="soon" />}
    </NavLink>
  );
}
