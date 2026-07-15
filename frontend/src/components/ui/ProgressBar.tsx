export interface ProgressBarProps {
  /** Memory used in MB */
  used: number;
  /** Total memory in MB */
  total: number;
  /** Optional label override. Defaults to "X / Y MB (Z%)" */
  label?: string;
  className?: string;
}

export function ProgressBar({
  used,
  total,
  label,
  className = "",
}: ProgressBarProps) {
  const percentage = total > 0 ? Math.round((used / total) * 100) : 0;
  const displayLabel = label ?? `${used} / ${total} MB (${percentage}%)`;

  return (
    <div
      className={`w-full ${className}`}
      role="group"
      aria-label="Memory usage"
    >
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-sm font-medium text-content-primary">Memory</span>
        <span className="text-sm text-content-secondary">{displayLabel}</span>
      </div>
      <div
        className="w-full h-2.5 rounded-full bg-surface-elevated overflow-hidden"
        role="progressbar"
        aria-valuenow={percentage}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Memory usage: ${displayLabel}`}
      >
        <div
          className={`
            h-full rounded-full transition-all duration-300 ease-out
            ${percentage >= 90 ? "bg-status-error" : percentage >= 70 ? "bg-status-warning" : "bg-accent"}
          `.trim()}
          style={{ width: `${Math.min(percentage, 100)}%` }}
        />
      </div>
    </div>
  );
}
