import { Outlet } from "react-router-dom";
import { useEffect } from "react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useUIStore } from "@/stores/uiStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import ErrorBoundary from "@/components/ErrorBoundary";

export function NavigationShell() {
  const { sidebarOpen, toggleSidebar, closeSidebar } = useUIStore();
  const fetchWorkspace = useWorkspaceStore((s) => s.fetchWorkspace);
  const workspace = useWorkspaceStore((s) => s.workspace);

  // Fetch workspace data on mount (ensures all child pages have data)
  useEffect(() => {
    if (!workspace) {
      fetchWorkspace();
    }
  }, [workspace, fetchWorkspace]);

  return (
    <div className="flex h-screen">
      {/* Sidebar — fixed left, 256px wide on md+, overlay on mobile */}
      <Sidebar isOpen={sidebarOpen} onClose={closeSidebar} />

      {/* Content area — offset by sidebar width on desktop */}
      <div className="flex-1 flex flex-col md:ml-sidebar-w min-w-0">
        {/* TopBar — sticky at top, 64px height */}
        <TopBar onMenuToggle={toggleSidebar} />

        {/* Scrollable main content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
