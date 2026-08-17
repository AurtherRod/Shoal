import { useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
} from "recharts";
import type { AdminUser } from "@/types/api";

interface AdminAnalyticsProps {
  users: AdminUser[];
}

export function AdminAnalytics({ users }: AdminAnalyticsProps) {
  // Signups over last 8 weeks
  const signupData = useMemo(() => {
    const weeks: Record<string, number> = {};
    const now = new Date();

    for (let i = 7; i >= 0; i--) {
      const weekStart = new Date(now);
      weekStart.setDate(weekStart.getDate() - i * 7);
      const label = weekStart.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
      weeks[label] = 0;
    }

    for (const user of users) {
      const regDate = new Date(user.registered_at);
      const diffDays = Math.floor(
        (now.getTime() - regDate.getTime()) / (1000 * 60 * 60 * 24),
      );
      const weekIndex = Math.floor(diffDays / 7);
      if (weekIndex <= 7) {
        const weekStart = new Date(now);
        weekStart.setDate(weekStart.getDate() - weekIndex * 7);
        const label = weekStart.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        });
        if (weeks[label] !== undefined) {
          weeks[label]++;
        }
      }
    }

    return Object.entries(weeks).map(([week, count]) => ({
      week,
      signups: count,
    }));
  }, [users]);

  // User growth cumulative
  const growthData = useMemo(() => {
    const sorted = [...users].sort(
      (a, b) =>
        new Date(a.registered_at).getTime() -
        new Date(b.registered_at).getTime(),
    );

    const points: Array<{ date: string; total: number }> = [];
    for (let i = 0; i < sorted.length; i++) {
      const date = new Date(sorted[i].registered_at).toLocaleDateString(
        "en-US",
        {
          month: "short",
          day: "numeric",
        },
      );
      // Deduplicate same-day entries
      if (points.length > 0 && points[points.length - 1].date === date) {
        points[points.length - 1].total = i + 1;
      } else {
        points.push({ date, total: i + 1 });
      }
    }

    // Only show last 15 data points for readability
    return points.slice(-15);
  }, [users]);

  // Workspace adoption rate
  const adoptionRate = useMemo(() => {
    if (users.length === 0) return 0;
    return Math.round(
      (users.filter((u) => u.workspace_slug !== null).length / users.length) *
        100,
    );
  }, [users]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
      {/* Weekly signups bar chart */}
      <div className="border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900">
            Weekly Signups
          </h3>
          <span className="text-xs text-gray-400">Last 8 weeks</span>
        </div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={signupData}>
              <XAxis
                dataKey="week"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: "#9ca3af" }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: "#9ca3af" }}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 8,
                  border: "1px solid #e5e7eb",
                  fontSize: 12,
                }}
              />
              <Bar dataKey="signups" fill="#7c3aed" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* User growth line chart */}
      <div className="border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900">User Growth</h3>
          <span className="text-xs text-gray-400">Cumulative</span>
        </div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={growthData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
              <XAxis
                dataKey="date"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: "#9ca3af" }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: "#9ca3af" }}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 8,
                  border: "1px solid #e5e7eb",
                  fontSize: 12,
                }}
              />
              <Line
                type="monotone"
                dataKey="total"
                stroke="#22c55e"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Quick metrics */}
      <div className="border border-gray-200 rounded-xl p-5 lg:col-span-2">
        <h3 className="text-sm font-semibold text-gray-900 mb-4">
          Key Metrics
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
          <MetricCard
            label="Adoption Rate"
            value={`${adoptionRate}%`}
            desc="Users with workspace"
          />
          <MetricCard
            label="Avg. per Week"
            value={String(
              Math.round(users.length / Math.max(1, signupData.length)),
            )}
            desc="New registrations"
          />
          <MetricCard
            label="Admin Users"
            value={String(users.filter((u) => u.role === "admin").length)}
            desc="With admin access"
          />
          <MetricCard
            label="Disabled"
            value={String(users.filter((u) => u.is_disabled).length)}
            desc="Deactivated accounts"
          />
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  desc,
}: {
  label: string;
  value: string;
  desc: string;
}) {
  return (
    <div>
      <p className="text-xs text-gray-400 uppercase tracking-wide">{label}</p>
      <p className="text-2xl font-bold text-gray-900 mt-1">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{desc}</p>
    </div>
  );
}
