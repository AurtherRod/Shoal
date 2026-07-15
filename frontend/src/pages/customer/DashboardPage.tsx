import { useEffect } from "react";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { CreateWorkspaceForm } from "@/components/workspace/CreateWorkspaceForm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ErrorState } from "@/components/feedback/ErrorState";

export default function DashboardPage() {
  const {
    workspace,
    apps,
    health,
    isLoading,
    error,
    fetchWorkspace,
    fetchHealth,
  } = useWorkspaceStore();

  useEffect(() => {
    fetchWorkspace();
    fetchHealth();
  }, [fetchWorkspace, fetchHealth]);

  if (isLoading && !workspace) {
    return <LoadingState />;
  }

  if (error && !workspace) {
    return <ErrorState message={error} onRetry={fetchWorkspace} />;
  }

  // No workspace — show creation form
  if (!workspace) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <EmptyState
          title="No Workspace Yet"
          description="Create a workspace to start deploying and managing your apps."
        />
        <div className="mt-8">
          <CreateWorkspaceForm />
        </div>
      </div>
    );
  }

  // Workspace exists — show details
  const memoryUsed = health?.memory?.total_allocated_to_apps_mb ?? 0;
  const memoryAvailable = health?.memory?.available_capacity_mb ?? 0;
  const memoryTotal = memoryUsed + memoryAvailable;

  return (
    <div className="space-y-6">
      <h1 className="text-heading-1 text-content-primary">Dashboard</h1>

      <Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-sm text-content-secondary">Workspace</p>
            <p className="text-lg font-semibold text-content-primary">
              {workspace.slug}
            </p>
          </div>
          <div>
            <p className="text-sm text-content-secondary">Created</p>
            <p className="text-lg font-semibold text-content-primary">
              {new Date(workspace.created_at).toLocaleDateString()}
            </p>
          </div>
          <div>
            <p className="text-sm text-content-secondary">Deployed Apps</p>
            <p className="text-lg font-semibold text-content-primary">
              {apps.length}
            </p>
          </div>
          <div>
            <p className="text-sm text-content-secondary">Memory</p>
            <p className="text-lg font-semibold text-content-primary">
              {memoryUsed} / {memoryTotal} MB
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
