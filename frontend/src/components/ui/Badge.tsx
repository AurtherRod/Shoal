export type AppStatus =
  | "running"
  | "stopped"
  | "error"
  | "deploying"
  | "removal-pending";

export interface StatusBadgeProps {
  status: AppStatus;
  className?: string;
}

const statusConfig: Record<AppStatus, { classes: string; label: string }> = {
  running: {
    classes: "bg-status-success/10 text-status-success",
    label: "Running",
  },
  stopped: {
    classes: "bg-status-warning/10 text-status-warning",
    label: "Stopped",
  },
  error: {
    classes: "bg-status-error/10 text-status-error",
    label: "Error",
  },
  deploying: {
    classes: "bg-status-info/10 text-status-info animate-pulse-slow",
    label: "Deploying",
  },
  "removal-pending": {
    classes: "bg-content-muted/10 text-content-muted",
    label: "Removal Pending",
  },
};

export function StatusBadge({ status, className = "" }: StatusBadgeProps) {
  const config = statusConfig[status];

  return (
    <span
      className={`
        inline-flex items-center gap-1.5
        px-2.5 py-0.5 rounded-full
        text-xs font-medium
        ${config.classes}
        ${className}
      `.trim()}
      role="status"
      aria-label={`Status: ${config.label}`}
    >
      <span
        className="w-1.5 h-1.5 rounded-full bg-current"
        aria-hidden="true"
      />
      {config.label}
    </span>
  );
}
