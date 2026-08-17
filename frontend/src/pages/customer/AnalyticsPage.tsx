import { useEffect } from "react";
import { DashboardWidgets } from "./DashboardWidgets";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useCreditStore } from "@/stores/creditStore";

export default function AnalyticsPage() {
  const fetchHealth = useWorkspaceStore((s) => s.fetchHealth);
  const { fetchCredits, fetchActivity } = useCreditStore();

  useEffect(() => {
    fetchHealth();
    fetchCredits();
    fetchActivity();
  }, [fetchHealth, fetchCredits, fetchActivity]);

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Analytics</h1>
      <p className="text-base text-gray-500 mb-6">
        Your workspace overview — apps, memory, and credit usage at a glance.
      </p>
      <DashboardWidgets />
    </div>
  );
}
