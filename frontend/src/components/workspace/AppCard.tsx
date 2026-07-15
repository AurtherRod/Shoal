import { useCallback } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/Badge";
import type { AppInstance } from "@/types/api";

export interface AppCardProps {
  app: AppInstance;
  isProcessing: boolean;
  onStop: (appId: string) => void;
  onRestart: (appId: string) => void;
  onViewLogs: (appId: string) => void;
  onUninstall: (appId: string) => void;
}

export function AppCard({
  app,
  isProcessing,
  onStop,
  onRestart,
  onViewLogs,
  onUninstall,
}: AppCardProps) {
  const handleStop = useCallback(() => onStop(app.id), [onStop, app.id]);
  const handleRestart = useCallback(
    () => onRestart(app.id),
    [onRestart, app.id],
  );
  const handleViewLogs = useCallback(
    () => onViewLogs(app.id),
    [onViewLogs, app.id],
  );
  const handleUninstall = useCallback(
    () => onUninstall(app.id),
    [onUninstall, app.id],
  );

  const showStopButton = app.status === "running";
  const showRestartButton =
    app.status === "stopped" || app.status === "running";

  return (
    <Card
      className={`flex flex-col justify-between ${isProcessing ? "opacity-75" : ""}`}
    >
      <div className="mb-4">
        {/* App name and status */}
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-heading-3 text-content-primary truncate mr-2">
            {app.app_name}
          </h3>
          <StatusBadge status={app.status} />
        </div>

        {/* Subdomain URL */}
        <a
          href={app.subdomain_url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-accent hover:text-accent-hover underline underline-offset-2 break-all"
        >
          {app.subdomain_url}
        </a>

        {/* Memory usage */}
        <p className="text-sm text-content-secondary mt-2">
          {app.memory_limit_mb} MB
        </p>
      </div>

      {/* Action buttons */}
      <div className="flex flex-wrap gap-2 pt-3 border-t border-border">
        {showStopButton && (
          <Button
            variant="secondary"
            size="sm"
            disabled={isProcessing}
            loading={isProcessing}
            onClick={handleStop}
            aria-label={`Stop ${app.app_name}`}
          >
            Stop
          </Button>
        )}

        {showRestartButton && (
          <Button
            variant="secondary"
            size="sm"
            disabled={isProcessing}
            loading={isProcessing}
            onClick={handleRestart}
            aria-label={`Restart ${app.app_name}`}
          >
            Restart
          </Button>
        )}

        <Button
          variant="ghost"
          size="sm"
          disabled={isProcessing}
          onClick={handleViewLogs}
          aria-label={`View logs for ${app.app_name}`}
        >
          View Logs
        </Button>

        <Button
          variant="danger"
          size="sm"
          disabled={isProcessing}
          onClick={handleUninstall}
          aria-label={`Uninstall ${app.app_name}`}
        >
          Uninstall
        </Button>
      </div>
    </Card>
  );
}
