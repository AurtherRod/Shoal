import type { ReactNode } from "react";

export interface PillButtonProps {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
  className?: string;
}

export function PillButton({
  active,
  onClick,
  children,
  count,
  className = "",
}: PillButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`
        inline-flex items-center gap-1.5
        rounded-full px-4 py-1.5
        text-sm font-medium
        transition-colors duration-150
        focus:outline-none focus:ring-2 focus:ring-border-focus focus:ring-offset-2 focus:ring-offset-bg-primary
        ${
          active
            ? "bg-accent text-accent-foreground hover:bg-accent-hover"
            : "border border-gray-300 text-gray-600 bg-transparent hover:bg-gray-50"
        }
        ${className}
      `.trim()}
      aria-pressed={active}
    >
      {children}
      {count !== undefined && count > 0 && (
        <span
          className={`
            text-xs font-medium
            ${active ? "text-accent-foreground/80" : "text-gray-500"}
          `.trim()}
        >
          ({count})
        </span>
      )}
    </button>
  );
}
