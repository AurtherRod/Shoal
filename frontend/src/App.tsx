import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ProtectedRoute } from "./components/guards/ProtectedRoute";
import { AdminRoute } from "./components/guards/AdminRoute";
import { NavigationShell } from "./components/layout/NavigationShell";
import { ToastContainer } from "./components/feedback/ToastContainer";
import { useThemeStore } from "./stores/themeStore";
import { ROUTES } from "./lib/constants";

// Lazy-loaded page components — Public
const LoginPage = lazy(() => import("./pages/auth/LoginPage"));
const RegisterPage = lazy(() => import("./pages/auth/RegisterPage"));

// Lazy-loaded page components — Customer (new routes)
const NewPage = lazy(() => import("./pages/customer/NewPage"));
const AnalyticsPage = lazy(() => import("./pages/customer/AnalyticsPage"));
const InstalledAppsPage = lazy(
  () => import("./pages/customer/InstalledAppsPage"),
);
const LiteCatalogPage = lazy(() => import("./pages/customer/LiteCatalogPage"));
const MediumCatalogPage = lazy(
  () => import("./pages/customer/MediumCatalogPage"),
);
const AIStudioPage = lazy(() => import("./pages/customer/AIStudioPage"));
const ShoalAppsPage = lazy(() => import("./pages/customer/ShoalAppsPage"));
const IndustryPacksPage = lazy(
  () => import("./pages/customer/IndustryPacksPage"),
);
const SettingsPage = lazy(() => import("./pages/customer/SettingsPage"));

// Lazy-loaded page components — Admin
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
          {/* Public routes */}
          <Route path={ROUTES.LOGIN} element={<LoginPage />} />
          <Route path={ROUTES.REGISTER} element={<RegisterPage />} />

          {/* Protected routes with NavigationShell */}
          <Route element={<ProtectedRoute />}>
            <Route element={<NavigationShell />}>
              {/* Root redirect to /new */}
              <Route path="/" element={<Navigate to={ROUTES.NEW} replace />} />

              {/* Chat / Agent page */}
              <Route path={ROUTES.NEW} element={<NewPage />} />

              {/* Analytics dashboard */}
              <Route path="/analytics" element={<AnalyticsPage />} />

              {/* Installed apps */}
              <Route path={ROUTES.INSTALLED} element={<InstalledAppsPage />} />

              {/* Catalog pages */}
              <Route path={ROUTES.LITE_CATALOG} element={<LiteCatalogPage />} />
              <Route
                path={ROUTES.MEDIUM_CATALOG}
                element={<MediumCatalogPage />}
              />
              <Route path={ROUTES.AI_STUDIO} element={<AIStudioPage />} />
              <Route path={ROUTES.SHOAL_APPS} element={<ShoalAppsPage />} />
              <Route
                path={ROUTES.INDUSTRY_PACKS}
                element={<IndustryPacksPage />}
              />

              {/* Settings */}
              <Route path={ROUTES.SETTINGS} element={<SettingsPage />} />

              {/* Admin routes */}
              <Route element={<AdminRoute />}>
                <Route path={ROUTES.ADMIN} element={<OverviewPage />} />
                <Route path={ROUTES.ADMIN_USERS} element={<UsersPage />} />
                <Route
                  path="/admin/users/:userId/manage"
                  element={<UserManagePage />}
                />
                <Route
                  path={ROUTES.ADMIN_CATALOG}
                  element={<CatalogManagementPage />}
                />
                <Route
                  path={ROUTES.ADMIN_RESOURCES}
                  element={<ResourcesPage />}
                />
                <Route path={ROUTES.ADMIN_AUDIT} element={<AuditPage />} />
              </Route>

              {/* Catch-all: redirect unknown paths to /new */}
              <Route path="*" element={<Navigate to={ROUTES.NEW} replace />} />
            </Route>
          </Route>
        </Routes>
        <ToastContainer />
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
