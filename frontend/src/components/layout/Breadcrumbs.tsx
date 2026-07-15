import { Link, useLocation } from "react-router-dom";
import { ROUTES } from "@/lib/constants";

interface BreadcrumbItem {
  label: string;
  path: string;
}

const PATH_LABELS: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/catalog": "Catalog",
  "/workspace": "Workspace",
  "/agent": "Agent",
  "/admin": "Admin Overview",
  "/admin/users": "Users",
  "/admin/catalog": "Catalog Management",
  "/admin/resources": "Resources",
  "/admin/audit": "Audit Logs",
};

function buildBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const items: BreadcrumbItem[] = [];

  // Direct match for known routes
  if (PATH_LABELS[pathname]) {
    items.push({ label: PATH_LABELS[pathname], path: pathname });
    return items;
  }

  // Build from path segments for nested/dynamic routes
  const segments = pathname.split("/").filter(Boolean);
  let currentPath = "";

  for (let i = 0; i < segments.length; i++) {
    currentPath += `/${segments[i]}`;

    if (PATH_LABELS[currentPath]) {
      items.push({ label: PATH_LABELS[currentPath], path: currentPath });
    } else if (segments[i] === "apps" && i > 0) {
      // /workspace/apps/:appId
      items.push({ label: "Workspace", path: ROUTES.WORKSPACE });
      if (segments[i + 1]) {
        items.push({ label: "App Details", path: pathname });
        break;
      }
    } else if (i === segments.length - 1 && !PATH_LABELS[currentPath]) {
      // Dynamic segment - show as-is with title case
      const label = segments[i].charAt(0).toUpperCase() + segments[i].slice(1);
      items.push({ label, path: currentPath });
    }
  }

  return items;
}

export function Breadcrumbs() {
  const { pathname } = useLocation();
  const items = buildBreadcrumbs(pathname);

  if (items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="flex items-center text-body-sm">
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <span key={item.path} className="flex items-center">
            {index > 0 && (
              <svg
                className="mx-2 h-3 w-3 text-content-muted"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 5l7 7-7 7"
                />
              </svg>
            )}
            {isLast ? (
              <span className="text-content-primary font-medium">
                {item.label}
              </span>
            ) : (
              <Link
                to={item.path}
                className="text-content-secondary hover:text-accent transition-colors"
              >
                {item.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
