import { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Menu, Bell, Server, Sparkles } from "lucide-react";
import {
  NotificationPopover,
  MemoryPoolPopover,
  UserMenuPopover,
} from "@/components/popovers";
import { deriveBreadcrumbs, getAvatarInitial } from "@/lib/utils";
import { useCreditStore } from "@/stores/creditStore";
import { useAuthStore } from "@/stores/authStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";

interface TopBarProps {
  onMenuToggle: () => void;
}

type ActivePopover = "notifications" | "memory" | "user" | null;

export function TopBar({ onMenuToggle }: TopBarProps) {
  const location = useLocation();
  const breadcrumbs = deriveBreadcrumbs(location.pathname);

  const { balance, isLoading, fetchCredits } = useCreditStore();
  const { user } = useAuthStore();
  const { toasts } = useNotificationStore();
  const workspaceApps = useWorkspaceStore((s) => s.apps);
  const health = useWorkspaceStore((s) => s.health);
  const fetchHealth = useWorkspaceStore((s) => s.fetchHealth);

  const [activePopover, setActivePopover] = useState<ActivePopover>(null);

  // Fetch credits and health on mount
  useEffect(() => {
    fetchCredits();
    fetchHealth();
  }, [fetchCredits, fetchHealth]);

  function togglePopover(popover: ActivePopover) {
    setActivePopover((current) => (current === popover ? null : popover));
  }

  // Derive unread status from toasts (notifications)
  const hasUnread = toasts.length > 0;

  // Map toasts to notification format for the popover
  const notifications = toasts.map((toast) => ({
    id: toast.id,
    title: toast.type === "error" ? "Error" : "Notification",
    message: toast.message,
    timestamp: new Date(toast.createdAt).toLocaleTimeString(),
    read: false,
  }));

  return (
    <header className="h-16 flex items-center px-6 border-b border-gray-100">
      {/* Left side */}
      <div className="flex items-center gap-3">
        {/* Hamburger menu button (mobile only) */}
        <button
          onClick={onMenuToggle}
          className="md:hidden p-2 text-gray-600"
          aria-label="Toggle menu"
        >
          <Menu size={20} />
        </button>

        {/* Breadcrumbs */}
        <nav className="flex items-center gap-1" aria-label="Breadcrumb">
          {breadcrumbs.map((crumb, index) => {
            const isLast = index === breadcrumbs.length - 1;
            return (
              <span key={index} className="flex items-center gap-1">
                {index > 0 && <span className="text-sm text-gray-400">/</span>}
                <span
                  className={`text-sm ${
                    isLast ? "text-gray-900" : "text-gray-400"
                  }`}
                >
                  {crumb.label}
                </span>
              </span>
            );
          })}
        </nav>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-4 ml-auto">
        {/* Notification bell */}
        <div className="relative">
          <button
            onClick={() => togglePopover("notifications")}
            className="text-gray-500 hover:text-gray-700 relative"
            aria-label="Notifications"
          >
            <Bell size={20} />
            {hasUnread && (
              <span className="absolute top-0 right-0 w-2 h-2 bg-red-500 rounded-full" />
            )}
          </button>
          <NotificationPopover
            isOpen={activePopover === "notifications"}
            onClose={() => setActivePopover(null)}
            notifications={notifications}
          />
        </div>

        {/* Server status */}
        <div className="relative">
          <button
            onClick={() => togglePopover("memory")}
            className="text-gray-500 hover:text-gray-700"
            aria-label="Server status"
          >
            <Server size={20} />
          </button>
          <MemoryPoolPopover
            isOpen={activePopover === "memory"}
            onClose={() => setActivePopover(null)}
            ramUsedGb={
              health?.memory
                ? health.memory.total_allocated_to_apps_mb / 1024
                : 0
            }
            ramTotalGb={
              health?.memory
                ? (health.memory.total_allocated_to_apps_mb +
                    health.memory.available_capacity_mb) /
                  1024
                : 16
            }
            slots={{
              lite: {
                used: workspaceApps.filter((a) => a.memory_limit_mb <= 512)
                  .length,
                max: "∞",
              },
              medium: {
                used: workspaceApps.filter(
                  (a) => a.memory_limit_mb > 512 && a.memory_limit_mb <= 2048,
                ).length,
                max: 32,
              },
              aiStudio: {
                used: workspaceApps.filter((a) => a.memory_limit_mb > 2048)
                  .length,
                max: 16,
              },
            }}
          />
        </div>

        {/* Credits display */}
        <div className="flex items-center gap-1">
          <Sparkles size={16} className="text-gray-500" />
          <span className="text-sm font-medium">
            {isLoading ? "—" : balance}
          </span>
        </div>

        {/* User avatar */}
        {user && (
          <div className="relative">
            <button
              onClick={() => togglePopover("user")}
              className="w-8 h-8 rounded-full bg-accent flex items-center justify-center text-white text-sm font-medium"
              aria-label="User menu"
            >
              {getAvatarInitial(user)}
            </button>
            <UserMenuPopover
              isOpen={activePopover === "user"}
              onClose={() => setActivePopover(null)}
              user={{
                name: user.email.split("@")[0],
                email: user.email,
              }}
            />
          </div>
        )}
      </div>
    </header>
  );
}
