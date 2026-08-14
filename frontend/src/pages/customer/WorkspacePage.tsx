import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { AppCard } from "@/components/workspace/AppCard";
import { UninstallConfirmDialog } from "@/components/workspace/UninstallConfirmDialog";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { EmptyState } from "@/components/feedback/EmptyState";
import { ROUTES } from "@/lib/constants";

export default function WorkspacePage() {
  const navigate = useNavigate();

  const workspace = useWorkspaceStore((s) => s.workspace);
  const apps = useWorkspaceStore((s) => s.apps);
  const isLoading = useWorkspaceStore((s) => s.isLoading);
  const error = useWorkspaceStore((s) => s.error);
  const fetchWorkspace = useWorkspaceStore((s) => s.fetchWorkspace);
  const stopApp = useWorkspaceStore((s) => s.stopApp);
  const restartApp = useWorkspaceStore((s) => s.restartApp);
  const uninstallApp = useWorkspaceStore((s) => s.uninstallApp);
  const addToast = useNotificationStore((s) => s.addToast);

  // Track which app is currently processing a lifecycle action
  const [processingAppId, setProcessingAppId] = useState<string | null>(null);

  // Track which app is pending uninstall confirmation
  const [uninstallingApp, setUninstallingApp] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isUninstalling, setIsUninstalling] = useState(false);

  useEffect(() => {
    if (!workspace) {
      fetchWorkspace();
    }
  }, [workspace, fetchWorkspace]);

  const handleStop = useCallback(
    async (appId: string) => {
      setProcessingAppId(appId);
      try {
        await stopApp(appId);
      } catch {
        addToast({ type: "error", message: "Failed to stop app" });
      } finally {
        setProcessingAppId(null);
      }
    },
    [stopApp, addToast],
  );

  const handleRestart = useCallback(
    async (appId: string) => {
      setProcessingAppId(appId);
      try {
        await restartApp(appId);
      } catch {
        addToast({ type: "error", message: "Failed to restart app" });
      } finally {
        setProcessingAppId(null);
      }
    },
    [restartApp, addToast],
  );

  const handleViewLogs = useCallback(
    (appId: string) => {
      navigate(`/installed/apps/${appId}`);
    },
    [navigate],
  );

  const handleUninstall = useCallback(
    (appId: string) => {
      const app = apps.find((a) => a.id === appId);
      if (app) {
        setUninstallingApp({ id: app.id, name: app.app_name });
      }
    },
    [apps],
  );

  const handleUninstallConfirm = useCallback(async () => {
    if (!uninstallingApp) return;
    setIsUninstalling(true);
    setProcessingAppId(uninstallingApp.id);
    try {
      await uninstallApp(uninstallingApp.id);
    } finally {
      setIsUninstalling(false);
      setProcessingAppId(null);
      setUninstallingApp(null);
    }
  }, [uninstallingApp, uninstallApp]);

  const handleUninstallCancel = useCallback(() => {
    setUninstallingApp(null);
  }, []);

  const handleNavigateToCatalog = useCallback(() => {
    navigate(ROUTES.LITE_CATALOG);
  }, [navigate]);

  if (isLoading && !workspace) {
    return (
      <div className="space-y-6">
        <h1 className="text-heading-1 text-content-primary">Workspace</h1>
        <LoadingState variant="skeleton" count={3} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <h1 className="text-heading-1 text-content-primary">Workspace</h1>
        <ErrorState message={error} onRetry={fetchWorkspace} />
      </div>
    );
  }

  if (!apps || apps.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-heading-1 text-content-primary">Workspace</h1>
        <EmptyState
          title="No apps deployed"
          description="Browse the catalog to deploy your first application."
          actionLabel="Browse Catalog"
          onAction={handleNavigateToCatalog}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-heading-1 text-content-primary">Workspace</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {apps.map((app) => (
          <AppCard
            key={app.id}
            app={app}
            isProcessing={processingAppId === app.id}
            onStop={handleStop}
            onRestart={handleRestart}
            onViewLogs={handleViewLogs}
            onUninstall={handleUninstall}
          />
        ))}
      </div>

      <UninstallConfirmDialog
        open={!!uninstallingApp}
        appName={uninstallingApp?.name ?? ""}
        isUninstalling={isUninstalling}
        onConfirm={handleUninstallConfirm}
        onCancel={handleUninstallCancel}
      />
    </div>
  );
}
