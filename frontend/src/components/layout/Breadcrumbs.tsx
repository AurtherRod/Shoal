import { useLocation } from "react-router-dom";

const PATH_LABELS: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/catalog": "Catalog",
  "/workspace": "Workspace",
  "/agent": "Agent",
  "/admin": "Overview",
  "/admin/users": "Users",
  "/admin/catalog": "Catalog Management",
  "/admin/resources": "Resources",
  "/admin/audit": "Audit Logs",
};

export function Breadcrumbs() {
  const { pathname } = useLocation();

  // Simple page title from known paths
  const label = PATH_LABELS[pathname];

  // Handle dynamic routes
  if (!label) {
    if (pathname.includes("/workspace/apps/")) {
      return <PageTitle title="App Details" />;
    }
    // Fallback: capitalize last segment
    const segments = pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1] || "";
    return <PageTitle title={last.charAt(0).toUpperCase() + last.slice(1)} />;
  }

  return <PageTitle title={label} />;
}

function PageTitle({ title }: { title: string }) {
  return (
    <span className="text-sm font-medium text-content-primary">{title}</span>
  );
}
