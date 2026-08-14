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

// --- New Badge component ---

export interface BadgeProps {
  variant:
    | "count"
    | "soon"
    | "live"
    | "failed"
    | "configuring"
    | "access-granted"
    | "built-by-shoal";
  value?: string | number;
}

const badgeVariantConfig: Record<
  BadgeProps["variant"],
  { classes: string; label: string }
> = {
  count: {
    classes: "bg-accent text-white",
    label: "",
  },
  soon: {
    classes: "bg-badge-soon text-gray-900",
    label: "SOON",
  },
  live: {
    classes: "bg-badge-live text-white",
    label: "LIVE",
  },
  failed: {
    classes: "bg-badge-failed text-white",
    label: "Failed",
  },
  configuring: {
    classes: "bg-badge-configuring text-gray-900",
    label: "Configuring",
  },
  "access-granted": {
    classes: "bg-badge-live text-white",
    label: "ACCESS GRANTED",
  },
  "built-by-shoal": {
    classes: "border border-accent text-accent bg-transparent",
    label: "Built by Shoal",
  },
};

export function Badge({ variant, value }: BadgeProps) {
  // Count badge with value 0 renders nothing
  if (variant === "count" && value === 0) {
    return null;
  }

  const config = badgeVariantConfig[variant];
  const displayText = variant === "count" ? String(value) : config.label;

  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${config.classes}`}
    >
      {displayText}
    </span>
  );
}
