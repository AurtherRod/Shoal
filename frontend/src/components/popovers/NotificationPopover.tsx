import { useEffect, useRef } from "react";

export interface Notification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

export interface NotificationPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: Notification[];
}

export function NotificationPopover({
  isOpen,
  onClose,
  notifications,
}: NotificationPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return;

    function handleMouseDown(event: MouseEvent) {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    }

    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={popoverRef}
      className="absolute right-0 top-full mt-2 min-w-[320px] max-h-[400px] overflow-y-auto bg-white rounded-xl shadow-elevated border border-gray-200 animate-fade-in animate-slide-down z-50"
      role="menu"
      aria-label="Notifications"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-gray-100">
        <h3 className="text-base font-semibold text-content-primary">
          Notifications
        </h3>
      </div>

      {/* Content */}
      {notifications.length === 0 ? (
        <div className="flex items-center justify-center py-8">
          <p className="text-sm text-gray-400">No notifications yet.</p>
        </div>
      ) : (
        <ul>
          {notifications.map((notification, index) => (
            <li
              key={notification.id}
              className={`p-3 ${
                index < notifications.length - 1
                  ? "border-b border-gray-100"
                  : ""
              } ${
                !notification.read
                  ? "border-l-2 border-l-accent bg-accent/5"
                  : ""
              }`}
            >
              <p className="font-medium text-sm text-content-primary">
                {notification.title}
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {notification.message}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {notification.timestamp}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
