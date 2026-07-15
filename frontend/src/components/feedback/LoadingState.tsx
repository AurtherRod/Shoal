export interface LoadingStateProps {
  variant?: "skeleton" | "spinner";
  /** Number of skeleton cards to render (only applies to skeleton variant) */
  count?: number;
}

function SkeletonCard() {
  return (
    <div className="glass rounded-2xl p-6 animate-pulse" aria-hidden="true">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-lg bg-content-muted/20" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-1/3 rounded bg-content-muted/20" />
          <div className="h-3 w-1/2 rounded bg-content-muted/10" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="h-3 w-full rounded bg-content-muted/10" />
        <div className="h-3 w-2/3 rounded bg-content-muted/10" />
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <div
      className="flex items-center justify-center py-12"
      role="status"
      aria-label="Loading"
    >
      <svg
        className="animate-spin h-8 w-8 text-accent"
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
        />
      </svg>
      <span className="sr-only">Loading</span>
    </div>
  );
}

export function LoadingState({
  variant = "spinner",
  count = 3,
}: LoadingStateProps) {
  if (variant === "spinner") {
    return <Spinner />;
  }

  return (
    <div
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      role="status"
      aria-label="Loading content"
    >
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
      <span className="sr-only">Loading content</span>
    </div>
  );
}
