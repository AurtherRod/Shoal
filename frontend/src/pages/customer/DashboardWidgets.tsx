import { useMemo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Package, Zap, Server, Activity } from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useCreditStore } from "@/stores/creditStore";

const COLORS = ["#7c3aed", "#22c55e", "#f59e0b", "#ef4444", "#6366f1"];

export function DashboardWidgets() {
  const apps = useWorkspaceStore((s) => s.apps);
  const health = useWorkspaceStore((s) => s.health);
  const { balance, dailyUsed, dailyLimit } = useCreditStore();

  const runningCount = useMemo(
    () => apps.filter((a) => a.status === "running").length,
    [apps],
  );
  const totalMemory = useMemo(
    () => apps.reduce((sum, a) => sum + a.memory_limit_mb, 0),
    [apps],
  );

  // Mock credit usage data (last 7 days)
  const creditData = useMemo(() => {
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    return days.map((day, i) => ({
      day,
      used: Math.max(0, dailyUsed - i + Math.floor(Math.random() * 3)),
    }));
  }, [dailyUsed]);

  // App status distribution for pie chart
  const statusData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const app of apps) {
      counts[app.status] = (counts[app.status] || 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [apps]);

  return (
    <div className="space-y-6">
      {/* Quick stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <QuickStat
          icon={<Package size={18} />}
          label="Running Apps"
          value={String(runningCount)}
          color="text-green-600"
          bg="bg-green-50"
        />
        <QuickStat
          icon={<Server size={18} />}
          label="Memory Used"
          value={`${(totalMemory / 1024).toFixed(1)} GB`}
          color="text-blue-600"
          bg="bg-blue-50"
        />
        <QuickStat
          icon={<Zap size={18} />}
          label="Credits Today"
          value={`${dailyUsed}/${dailyLimit}`}
          color="text-purple-600"
          bg="bg-purple-50"
        />
        <QuickStat
          icon={<Activity size={18} />}
          label="Credit Balance"
          value={balance.toLocaleString()}
          color="text-amber-600"
          bg="bg-amber-50"
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Credit usage chart */}
        <div className="border border-gray-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">
            Credit Usage (7 days)
          </h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={creditData}>
                <defs>
                  <linearGradient
                    id="creditGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#7c3aed" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#9ca3af" }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#9ca3af" }}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: "1px solid #e5e7eb",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="used"
                  stroke="#7c3aed"
                  strokeWidth={2}
                  fill="url(#creditGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* App status pie chart */}
        <div className="border border-gray-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">
            App Status Distribution
          </h3>
          {statusData.length > 0 ? (
            <div className="h-48 flex items-center">
              <ResponsiveContainer width="60%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData}
                    cx="50%"
                    cy="50%"
                    outerRadius={70}
                    dataKey="value"
                    stroke="none"
                  >
                    {statusData.map((_, index) => (
                      <Cell key={index} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex-1 space-y-2">
                {statusData.map((entry, index) => (
                  <div
                    key={entry.name}
                    className="flex items-center gap-2 text-sm"
                  >
                    <div
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: COLORS[index % COLORS.length] }}
                    />
                    <span className="text-gray-600 capitalize">
                      {entry.name}
                    </span>
                    <span className="ml-auto font-medium text-gray-900">
                      {entry.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-48 flex items-center justify-center text-sm text-gray-400">
              No apps installed yet
            </div>
          )}
        </div>
      </div>

      {/* Memory gauge */}
      {health?.memory && (
        <div className="border border-gray-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">
            Server Memory
          </h3>
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      (health.memory.total_allocated_to_apps_mb /
                        (health.memory.total_allocated_to_apps_mb +
                          health.memory.available_capacity_mb)) *
                        100,
                    )}%`,
                  }}
                />
              </div>
            </div>
            <span className="text-sm text-gray-600 whitespace-nowrap">
              {(health.memory.total_allocated_to_apps_mb / 1024).toFixed(1)} /{" "}
              {(
                (health.memory.total_allocated_to_apps_mb +
                  health.memory.available_capacity_mb) /
                1024
              ).toFixed(1)}{" "}
              GB
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function QuickStat({
  icon,
  label,
  value,
  color,
  bg,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
  bg: string;
}) {
  return (
    <div className="border border-gray-200 rounded-xl p-4">
      <div
        className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center ${color} mb-3`}
      >
        {icon}
      </div>
      <p className="text-xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </div>
  );
}
