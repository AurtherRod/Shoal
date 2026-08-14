import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { EmptyState } from "@/components/feedback/EmptyState";
import { ROUTES } from "@/lib/constants";
import type { LogResponse } from "@/types/api";

const MAX_LOG_LINES = 200;

function truncateLines(text: string, maxLines: number): string {
  const lines = text.split("\n");
  if (lines.length <= maxLines) return text;
  return lines.slice(0, maxLines).join("\n");
}

export default function AppDetailPage() {
  const { appId } = useParams<{ appId: string }>();
  const navigate = useNavigate();

  const apps = useWorkspaceStore((s) => s.apps);
  const fetchLogs = useWorkspaceStore((s) => s.fetchLogs);
  const workspace = useWorkspaceStore((s) => s.workspace);
  const fetchWorkspace = useWorkspaceStore((s) => s.fetchWorkspace);

  const [logs, setLogs] = useState<LogResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const appName = apps.find((a) => a.id === appId)?.app_name ?? "App";

  const loadLogs = useCallback(async () => {
    if (!appId) return;
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetchLogs(appId);
      setLogs(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch logs");
    } finally {
      setIsLoading(false);
    }
  }, [appId, fetchLogs]);

  useEffect(() => {
    // Ensure workspace data is loaded (for app name resolution)
    if (!workspace) {
      fetchWorkspace();
    }
  }, [workspace, fetchWorkspace]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleBack = useCallback(() => {
    navigate(ROUTES.INSTALLED);
  }, [navigate]);

  const hasLogs =
    logs !== null && (logs.stdout.trim() !== "" || logs.stderr.trim() !== "");

  return (
    <div className="space-y-6">
      {/* Header with back button */}
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={handleBack}
          aria-label="Back to workspace"
        >
          <svg
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 19l-7-7 7-7"
            />
          </svg>
          Back
        </Button>
        <h1 className="text-heading-1 text-content-primary">
          Logs — {appName}
        </h1>
      </div>

      {/* Loading state */}
      {isLoading && <LoadingState variant="spinner" />}

      {/* Error state */}
      {!isLoading && error && <ErrorState message={error} onRetry={loadLogs} />}

      {/* Empty state */}
      {!isLoading && !error && !hasLogs && (
        <EmptyState
          title="No logs available yet"
          description="Logs will appear here once the app starts producing output."
        />
      )}

      {/* Logs display */}
      {!isLoading && !error && hasLogs && logs && (
        <div className="space-y-4">
          {/* stdout section */}
          {logs.stdout.trim() !== "" && (
            <Card>
              <CardHeader title="stdout" subtitle="Standard output" />
              <div
                className="overflow-auto max-h-96 rounded-lg bg-bg-primary p-4 border border-border"
                role="log"
                aria-label="Standard output logs"
              >
                <pre className="font-mono text-sm text-content-primary whitespace-pre-wrap break-words">
                  {truncateLines(logs.stdout, MAX_LOG_LINES)}
                </pre>
              </div>
            </Card>
          )}

          {/* stderr section */}
          {logs.stderr.trim() !== "" && (
            <Card>
              <CardHeader title="stderr" subtitle="Standard error" />
              <div
                className="overflow-auto max-h-96 rounded-lg bg-status-error/5 p-4 border border-status-error/20"
                role="log"
                aria-label="Standard error logs"
              >
                <pre className="font-mono text-sm text-status-error whitespace-pre-wrap break-words">
                  {truncateLines(logs.stderr, MAX_LOG_LINES)}
                </pre>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
