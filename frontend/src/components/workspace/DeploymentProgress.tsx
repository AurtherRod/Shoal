/**
 * DeploymentProgress
 *
 * Deploying an app is a multi-stage operation that takes minutes: the image is
 * pulled, the container starts, then Traefik has to pick up the new route
 * before the public URL answers. Without feedback the UI looks frozen and users
 * click away — or open the URL before routing is live and think it's broken.
 *
 * Stages reflect real backend state (see GET .../apps/:appId/ready), not a timer.
 */

export type DeployStage =
  | "pulling"
  | "starting"
  | "routing"
  | "ready"
  | "error";

export interface DeploymentProgressProps {
  appName: string;
  stage: DeployStage;
  elapsedMs: number;
  url?: string | null;
  errorMessage?: string | null;
}

interface StepDef {
  key: Exclude<DeployStage, "error">;
  label: string;
  detail: string;
}

const STEPS: StepDef[] = [
  {
    key: "pulling",
    label: "Fetching application image",
    detail: "Downloading the container image to your server.",
  },
  {
    key: "starting",
    label: "Starting container",
    detail: "Allocating memory and booting the application.",
  },
  {
    key: "routing",
    label: "Configuring secure routing",
    detail: "Publishing your subdomain and enabling HTTPS.",
  },
  {
    key: "ready",
    label: "Ready",
    detail: "Your app is live and reachable.",
  },
];

const ORDER: Record<Exclude<DeployStage, "error">, number> = {
  pulling: 0,
  starting: 1,
  routing: 2,
  ready: 3,
};

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

function CheckIcon() {
  return (
    <svg
      className="h-3.5 w-3.5"
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M16.704 5.29a1 1 0 010 1.42l-7.5 7.5a1 1 0 01-1.42 0l-3.5-3.5a1 1 0 011.42-1.42l2.79 2.79 6.79-6.79a1 1 0 011.42 0z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function Spinner() {
  return (
    <svg
      className="animate-spin h-3.5 w-3.5"
      viewBox="0 0 24 24"
      fill="none"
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
  );
}

export function DeploymentProgress({
  appName,
  stage,
  elapsedMs,
  url,
  errorMessage,
}: DeploymentProgressProps) {
  if (stage === "error") {
    return (
      <div className="space-y-3" role="alert">
        <p className="text-sm text-content-secondary">
          Deployment of{" "}
          <span className="font-semibold text-content-primary">{appName}</span>{" "}
          did not complete.
        </p>
        <div className="rounded-xl bg-status-error/10 border border-status-error/20 p-3">
          <p className="text-sm text-status-error">
            {errorMessage ||
              "The application failed to start. No resources were left behind."}
          </p>
        </div>
      </div>
    );
  }

  const currentIndex = ORDER[stage];
  const isDone = stage === "ready";

  return (
    <div
      className="space-y-4"
      role="status"
      aria-live="polite"
      aria-busy={!isDone}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-content-secondary">
          {isDone ? "Deployed " : "Deploying "}
          <span className="font-semibold text-content-primary">{appName}</span>
        </p>
        <span className="text-xs font-mono text-content-muted tabular-nums">
          {formatElapsed(elapsedMs)}
        </span>
      </div>

      <ol className="space-y-2.5">
        {STEPS.map((step) => {
          const idx = ORDER[step.key];
          const complete =
            idx < currentIndex || (isDone && idx <= currentIndex);
          const active = idx === currentIndex && !isDone;
          const pending = idx > currentIndex;

          return (
            <li key={step.key} className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  complete
                    ? "border-status-success bg-status-success text-white"
                    : active
                      ? "border-accent text-accent"
                      : "border-border text-content-disabled"
                }`}
              >
                {complete ? <CheckIcon /> : active ? <Spinner /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block text-sm ${
                    pending
                      ? "text-content-disabled"
                      : active
                        ? "font-semibold text-content-primary"
                        : "text-content-primary"
                  }`}
                >
                  {step.label}
                </span>
                {active && (
                  <span className="block text-xs text-content-muted mt-0.5">
                    {step.detail}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {!isDone && (
        <p className="text-xs text-content-muted border-t border-border pt-3">
          This usually takes 2–3 minutes. Secure routing is the slowest step —
          you can safely leave this open.
        </p>
      )}

      {isDone && url && (
        <div className="border-t border-border pt-3">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-hover transition-colors"
          >
            Open {appName}
            <svg
              className="h-3.5 w-3.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25"
              />
            </svg>
          </a>
        </div>
      )}
    </div>
  );
}
