import { useEffect, useState, useCallback } from "react";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import { API } from "@/lib/constants";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { DeployConfirmDialog } from "@/components/workspace/DeployConfirmDialog";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/feedback/ErrorState";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ERROR_MESSAGES } from "@/lib/errorMessages";
import type { CatalogEntry, CatalogResponse } from "@/types/api";

export default function CatalogPage() {
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [availableMemoryMb, setAvailableMemoryMb] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Deployment state
  const [selectedApp, setSelectedApp] = useState<CatalogEntry | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);

  const workspace = useWorkspaceStore((s) => s.workspace);
  const deployApp = useWorkspaceStore((s) => s.deployApp);
  const fetchWorkspace = useWorkspaceStore((s) => s.fetchWorkspace);
  const addToast = useNotificationStore((s) => s.addToast);

  const fetchCatalog = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiClient.get<CatalogResponse>(API.CATALOG);
      setCatalog(response.apps);
      setAvailableMemoryMb(response.available_memory_mb);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalog");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const handleDeployClick = useCallback((app: CatalogEntry) => {
    setSelectedApp(app);
  }, []);

  const handleDeployCancel = useCallback(() => {
    if (!isDeploying) {
      setSelectedApp(null);
    }
  }, [isDeploying]);

  const handleDeployConfirm = useCallback(async () => {
    if (!selectedApp || !workspace) return;

    setIsDeploying(true);
    try {
      await deployApp(selectedApp.app_name);
      setSelectedApp(null);
      // Refresh workspace data to show the new app
      await fetchWorkspace();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 422) {
          // Insufficient memory - extract available amount from body if possible
          const body = err.body as
            | { error?: { details?: { available_mb?: number } } }
            | undefined;
          const availableMb = body?.error?.details?.available_mb;
          const msg =
            availableMb !== undefined
              ? `Insufficient memory. ${availableMb} MB available.`
              : ERROR_MESSAGES.INSUFFICIENT_MEMORY;
          addToast({ type: "error", message: msg });
        } else if (err.status === 409) {
          addToast({ type: "error", message: ERROR_MESSAGES.ALREADY_DEPLOYED });
        } else {
          addToast({
            type: "error",
            message: err.message || ERROR_MESSAGES.GENERIC,
          });
        }
      } else {
        addToast({
          type: "error",
          message: err instanceof Error ? err.message : ERROR_MESSAGES.GENERIC,
        });
      }
      setSelectedApp(null);
    } finally {
      setIsDeploying(false);
    }
  }, [selectedApp, workspace, deployApp, fetchWorkspace, addToast]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <h1 className="text-heading-1 text-content-primary">App Catalog</h1>
        <LoadingState variant="skeleton" count={6} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <h1 className="text-heading-1 text-content-primary">App Catalog</h1>
        <ErrorState message={error} onRetry={fetchCatalog} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-heading-1 text-content-primary">App Catalog</h1>
        <p className="text-sm text-content-secondary">
          {availableMemoryMb} MB available
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {catalog.map((app) => {
          const insufficientMemory = app.memory_mb > availableMemoryMb;
          return (
            <Card key={app.app_name} className="flex flex-col justify-between">
              <div className="mb-4">
                <div className="flex items-center gap-3 mb-3">
                  {app.logo_url ? (
                    <img
                      src={app.logo_url}
                      alt={`${app.app_name} logo`}
                      className="w-10 h-10 rounded-lg object-contain bg-surface-elevated p-1"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-accent/10 flex items-center justify-center">
                      <span className="text-lg font-bold text-accent">
                        {app.app_name.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                  <div>
                    <h3 className="text-heading-3 text-content-primary">
                      {app.app_name}
                    </h3>
                    <span className="text-xs text-content-muted">
                      {app.memory_mb} MB
                    </span>
                  </div>
                </div>
                <p className="text-sm text-content-secondary">
                  {app.description}
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleDeployClick(app)}
                disabled={insufficientMemory || isDeploying}
                className="w-full"
                title={
                  insufficientMemory
                    ? "Insufficient memory available"
                    : undefined
                }
              >
                {insufficientMemory ? "Insufficient Memory" : "Deploy"}
              </Button>
            </Card>
          );
        })}
      </div>

      {/* Deploy Confirmation Dialog */}
      <DeployConfirmDialog
        open={selectedApp !== null}
        appName={selectedApp?.app_name ?? ""}
        memoryMb={selectedApp?.memory_mb ?? 0}
        onConfirm={handleDeployConfirm}
        onCancel={handleDeployCancel}
        isDeploying={isDeploying}
      />
    </div>
  );
}
