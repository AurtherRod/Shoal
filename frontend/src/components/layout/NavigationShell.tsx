import { useState, useCallback } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function NavigationShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleMenuToggle = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  const handleSidebarClose = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  return (
    <div className="min-h-screen bg-bg-primary">
      {/* Sidebar */}
      <Sidebar isOpen={sidebarOpen} onClose={handleSidebarClose} />

      {/* Top bar */}
      <TopBar onMenuToggle={handleMenuToggle} />

      {/* Main content area */}
      <main className="md:ml-64 pt-14 min-h-screen">
        <div className="p-5 md:p-6 lg:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
