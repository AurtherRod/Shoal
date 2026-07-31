import { useEffect, useState, useCallback } from "react";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import { API } from "@/lib/constants";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { DeployConfirmDialog } from "@/components/workspace/DeployConfirmDialog";
import type { DeployStage } from "@/components/workspace/DeploymentProgress";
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
  const [selectedApp, setSelectedApp] = useState<CatalogEntry | null>(null);
  const [expandedApp, setExpandedApp] = useState<string | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployStage, setDeployStage] = useState<DeployStage | undefined>(
    undefined,
  );
  const [elapsedMs, setElapsedMs] = useState(0);
  const [deployUrl, setDeployUrl] = useState<string | null>(null);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");

  const workspace = useWorkspaceStore((s) => s.workspace);
  const deployApp = useWorkspaceStore((s) => s.deployApp);
  const waitForAppReady = useWorkspaceStore((s) => s.waitForAppReady);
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

  const handleDeployConfirm = useCallback(async () => {
    if (!selectedApp || !workspace) return;
    const appName = selectedApp.app_name;
    setIsDeploying(true);
    setDeployError(null);
    setDeployUrl(null);
    setDeployStage("pulling");

    // Drive the elapsed counter so the view never looks frozen.
    const startedAt = Date.now();
    setElapsedMs(0);
    const ticker = window.setInterval(
      () => setElapsedMs(Date.now() - startedAt),
      1000,
    );

    try {
      const instance = await deployApp(appName);
      if (!instance) throw new Error("Deployment did not return an instance");

      setDeployUrl(instance.subdomain_url ?? null);
      // Container exists now, but the public hostname is not routable yet.
      setDeployStage("routing");

      const ready = await waitForAppReady(instance.id, (stage) => {
        if (stage === "ready") setDeployStage("ready");
        else if (stage === "routing") setDeployStage("routing");
        else if (stage === "starting") setDeployStage("starting");
      });

      await fetchWorkspace();

      if (ready) {
        setDeployStage("ready");
        addToast({ type: "success", message: `${appName} is live` });
      } else {
        // Container is up but routing hasn't settled within our window. This is
        // recoverable — surface it as a notice, not a failure.
        setSelectedApp(null);
        setDeployStage(undefined);
        addToast({
          type: "info",
          message: `${appName} is starting. Its URL may take another minute.`,
        });
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 422) {
          const body = err.body as
            | { error?: { details?: { available_mb?: number } } }
            | undefined;
          const availableMb = body?.error?.details?.available_mb;
          addToast({
            type: "error",
            message:
              availableMb !== undefined
                ? `Insufficient memory. ${availableMb} MB available.`
                : ERROR_MESSAGES.INSUFFICIENT_MEMORY,
          });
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
      setDeployStage(undefined);
    } finally {
      window.clearInterval(ticker);
      setIsDeploying(false);
    }
  }, [
    selectedApp,
    workspace,
    deployApp,
    waitForAppReady,
    fetchWorkspace,
    addToast,
  ]);

  const closeDeployDialog = useCallback(() => {
    // Block dismissal mid-flight so the user can't lose the progress view.
    if (isDeploying) return;
    setSelectedApp(null);
    setDeployStage(undefined);
    setDeployError(null);
    setDeployUrl(null);
    setElapsedMs(0);
  }, [isDeploying]);

  if (isLoading)
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-content-primary">App Catalog</h1>
        <LoadingState variant="skeleton" count={6} />
      </div>
    );
  if (error)
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-content-primary">App Catalog</h1>
        <ErrorState message={error} onRetry={fetchCatalog} />
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">
            App Catalog
          </h1>
          <p className="text-sm text-content-muted mt-0.5">
            Deploy apps to your workspace in one click.
          </p>
        </div>
        <span className="text-sm text-content-secondary bg-bg-secondary px-3 py-1.5 rounded-full font-medium">
          {availableMemoryMb} MB available
        </span>
      </div>

      {/* Search + Category filters */}
      <div className="space-y-3">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search apps..."
          className="w-full max-w-sm px-4 py-2 rounded-lg bg-surface border border-border text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent/40"
        />
        <div className="flex flex-wrap gap-2">
          {[
            "all",
            "productivity",
            "development",
            "monitoring",
            "automation",
            "infrastructure",
            "media",
            "analytics",
          ].map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${activeCategory === cat ? "bg-accent text-white" : "bg-bg-secondary text-content-secondary hover:text-content-primary"}`}
            >
              {cat.charAt(0).toUpperCase() + cat.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {catalog
          .filter(
            (app) =>
              activeCategory === "all" || app.category === activeCategory,
          )
          .filter(
            (app) =>
              !searchQuery ||
              app.app_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
              app.description.toLowerCase().includes(searchQuery.toLowerCase()),
          )
          .map((app) => {
            const insufficientMemory = app.memory_mb > availableMemoryMb;
            const isExpanded = expandedApp === app.app_name;
            return (
              <Card
                key={app.app_name}
                className="flex flex-col !p-0 overflow-hidden"
              >
                {/* Header */}
                <div className="p-5 flex-1">
                  <div className="flex items-start gap-3.5 mb-3">
                    <div className="w-11 h-11 rounded-xl bg-bg-secondary flex items-center justify-center shrink-0 p-1.5">
                      {app.logo_url ? (
                        <img
                          src={app.logo_url}
                          alt=""
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = "";
                            (e.target as HTMLImageElement).style.display =
                              "none";
                          }}
                        />
                      ) : (
                        <span className="text-lg font-bold text-accent">
                          {app.app_name.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-semibold text-content-primary">
                        {app.app_name}
                      </h3>
                      <p className="text-xs text-content-muted mt-0.5">
                        {app.memory_mb} MB
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-content-secondary leading-relaxed">
                    {app.description}
                  </p>

                  {/* Expandable description */}
                  {app.long_description && (
                    <>
                      {isExpanded && (
                        <p className="text-sm text-content-secondary leading-relaxed mt-2 pt-2 border-t border-border animate-fade-in">
                          {app.long_description}
                        </p>
                      )}
                      <button
                        onClick={() =>
                          setExpandedApp(isExpanded ? null : app.app_name)
                        }
                        className="text-xs text-accent font-medium mt-2 hover:underline"
                      >
                        {isExpanded ? "Show less" : "More →"}
                      </button>
                    </>
                  )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3 border-t border-border bg-bg-secondary/30">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setSelectedApp(app)}
                    disabled={insufficientMemory || isDeploying}
                    className="w-full"
                  >
                    {insufficientMemory ? "Insufficient Memory" : "Deploy"}
                  </Button>
                </div>
              </Card>
            );
          })}
      </div>

      <DeployConfirmDialog
        open={selectedApp !== null}
        appName={selectedApp?.app_name ?? ""}
        memoryMb={selectedApp?.memory_mb ?? 0}
        onConfirm={handleDeployConfirm}
        onCancel={closeDeployDialog}
        isDeploying={isDeploying}
        stage={deployStage}
        elapsedMs={elapsedMs}
        url={deployUrl}
        errorMessage={deployError}
      />
    </div>
  );
}
