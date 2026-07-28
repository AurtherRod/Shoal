import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ProtectedRoute } from "./components/guards/ProtectedRoute";
import { AdminRoute } from "./components/guards/AdminRoute";
import { NavigationShell } from "./components/layout/NavigationShell";
import { ToastContainer } from "./components/feedback/ToastContainer";
import { useThemeStore } from "./stores/themeStore";

// Lazy-loaded page components
const LoginPage = lazy(() => import("./pages/auth/LoginPage"));
const RegisterPage = lazy(() => import("./pages/auth/RegisterPage"));
const DashboardPage = lazy(() => import("./pages/customer/DashboardPage"));
const CatalogPage = lazy(() => import("./pages/customer/CatalogPage"));
const WorkspacePage = lazy(() => import("./pages/customer/WorkspacePage"));
const AppDetailPage = lazy(() => import("./pages/customer/AppDetailPage"));
const AgentChatPage = lazy(() => import("./pages/customer/AgentChatPage"));
const OverviewPage = lazy(() => import("./pages/admin/OverviewPage"));
const UsersPage = lazy(() => import("./pages/admin/UsersPage"));
const UserManagePage = lazy(() => import("./pages/admin/UserManagePage"));
const CatalogManagementPage = lazy(
  () => import("./pages/admin/CatalogManagementPage"),
);
const ResourcesPage = lazy(() => import("./pages/admin/ResourcesPage"));
const AuditPage = lazy(() => import("./pages/admin/AuditPage"));

function LoadingFallback() {
  return (
    <div className="flex h-screen items-center justify-center bg-bg-primary">
      <div className="animate-pulse-subtle text-content-secondary">
        Loading...
      </div>
    </div>
  );
}

function App() {
  useEffect(() => {
    useThemeStore.getState().initialize();
  }, []);

  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingFallback />}>
        <Routes>
          {/* Root redirect */}
          <Route path="/" element={<Navigate to="/login" replace />} />

          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* Protected routes with NavigationShell */}
          <Route element={<ProtectedRoute />}>
            <Route element={<NavigationShell />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/catalog" element={<CatalogPage />} />
              <Route path="/workspace" element={<WorkspacePage />} />
              <Route
                path="/workspace/apps/:appId"
                element={<AppDetailPage />}
              />
              <Route path="/agent" element={<AgentChatPage />} />

              {/* Admin routes */}
              <Route element={<AdminRoute />}>
                <Route path="/admin" element={<OverviewPage />} />
                <Route path="/admin/users" element={<UsersPage />} />
                <Route
                  path="/admin/users/:userId/manage"
                  element={<UserManagePage />}
                />
                <Route
                  path="/admin/catalog"
                  element={<CatalogManagementPage />}
                />
                <Route path="/admin/resources" element={<ResourcesPage />} />
                <Route path="/admin/audit" element={<AuditPage />} />
              </Route>
            </Route>
          </Route>
        </Routes>
        <ToastContainer />
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
