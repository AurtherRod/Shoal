import {
  Settings,
  Pin,
  Trash2,
  ExternalLink as ExternalLinkIcon,
} from "lucide-react";
import { ProgressBar } from "./ProgressBar";

export interface AppCardProps {
  app: {
    name: string;
    icon: string;
    description: string;
    category: string;
    size?: string;
    tier: "lite" | "medium" | "ai-studio";
    tags?: string[];
    subdomainUrl?: string;
  };
  status?:
    | "running"
    | "failed"
    | "deploying"
    | "available"
    | "installed"
    | "coming-soon";
  progress?: number;
  errorMessage?: string;
  errorLogs?: string;
  onDeploy?: () => void;
  onOpen?: () => void;
  onRetry?: () => void;
  onDelete?: () => void;
  onSettings?: () => void;
  onPin?: () => void;
  onNameClick?: () => void;
}

export function AppCard({
  app,
  status,
  progress,
  errorMessage,
  errorLogs,
  onDeploy,
  onOpen,
  onRetry,
  onDelete,
  onSettings,
  onPin,
  onNameClick,
}: AppCardProps) {
  const tierLabel =
    app.tier === "ai-studio"
      ? "AI Studio"
      : app.tier === "medium"
        ? "Medium"
        : "Lite";
  const tierColor =
    app.tier === "lite"
      ? "bg-green-100 text-green-700"
      : app.tier === "medium"
        ? "bg-blue-100 text-blue-700"
        : "bg-purple-100 text-purple-700";

  return (
    <div className="border border-gray-200 rounded-xl p-5 bg-white">
      {/* Header row: icon + name + status badge */}
      <div className="flex items-start gap-3">
        {/* App icon */}
        <div className="w-11 h-11 rounded-xl flex-shrink-0 overflow-hidden flex items-center justify-center bg-gray-100">
          {app.icon ? (
            <img
              src={app.icon}
              alt={`${app.name} icon`}
              className="w-11 h-11 rounded-xl object-cover"
            />
          ) : (
            <span className="text-lg font-semibold text-gray-400">
              {app.name.charAt(0).toUpperCase()}
            </span>
          )}
        </div>

        {/* Name + badge + description */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3
              className={`text-base font-semibold text-gray-900 truncate ${onNameClick ? "cursor-pointer hover:text-accent" : ""}`}
              onClick={onNameClick}
            >
              {app.name}
            </h3>
            {status === "running" && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-green-600">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                LIVE
              </span>
            )}
            {status === "failed" && (
              <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-red-100 text-red-600">
                Failed
              </span>
            )}
            {status === "deploying" && (
              <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                Configuring
              </span>
            )}
          </div>
          <p className="text-sm text-gray-500 mt-0.5">{app.description}</p>
        </div>
      </div>

      {/* Tags row */}
      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        <span className="text-xs border border-gray-200 text-gray-600 px-2 py-0.5 rounded">
          Open source
        </span>
        <span className={`text-xs px-2 py-0.5 rounded ${tierColor}`}>
          {tierLabel}
        </span>
        {app.category && (
          <span className="text-xs border border-gray-200 text-gray-600 px-2 py-0.5 rounded">
            {app.category}
          </span>
        )}
      </div>

      {/* Subdomain URL */}
      {app.subdomainUrl && status !== "failed" && (
        <div className="mt-3">
          <div className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 truncate">
            {app.subdomainUrl.replace(/^https?:\/\//, "")}
          </div>
        </div>
      )}

      {/* Error section for failed apps */}
      {status === "failed" && (
        <div className="mt-3 space-y-2">
          {errorMessage && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-600">
              {errorMessage}
            </div>
          )}
          {errorLogs && (
            <div className="rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-xs text-gray-600 font-mono whitespace-pre-wrap max-h-24 overflow-y-auto">
              {errorLogs}
            </div>
          )}
        </div>
      )}

      {/* Deploying progress */}
      {status === "deploying" && (
        <div className="mt-3">
          <ProgressBar
            used={progress ?? 0}
            total={100}
            label={`${progress ?? 0}%`}
          />
        </div>
      )}

      {/* Action button + icons row */}
      <div className="flex items-center gap-2 mt-4">
        {/* Main action button */}
        {status === "running" && (
          <button
            onClick={onOpen}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
          >
            <ExternalLinkIcon size={14} />
            Open
          </button>
        )}
        {status === "failed" && (
          <button
            onClick={onRetry}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
          >
            Retry
          </button>
        )}
        {status === "deploying" && (
          <button
            disabled
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-gray-200 text-gray-500 text-sm font-medium cursor-not-allowed"
          >
            Deploying...
          </button>
        )}
        {status === "available" && (
          <button
            onClick={onDeploy}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
          >
            Deploy
          </button>
        )}
        {status === "installed" && (
          <button
            onClick={onOpen}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
          >
            <ExternalLinkIcon size={14} />
            Open
          </button>
        )}
        {status === "coming-soon" && (
          <button
            disabled
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-gray-100 text-gray-400 text-sm font-medium cursor-not-allowed"
          >
            Coming Soon
          </button>
        )}

        {/* Icon actions to the right of button */}
        <div className="flex items-center gap-1.5">
          {onSettings && (
            <button
              onClick={onSettings}
              className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
              aria-label="Settings"
            >
              <Settings size={16} />
            </button>
          )}
          {onPin && (
            <button
              onClick={onPin}
              className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
              aria-label="Pin"
            >
              <Pin size={16} />
            </button>
          )}
          {onDelete && (
            <button
              onClick={onDelete}
              className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
              aria-label="Delete"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
