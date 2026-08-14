import { Settings, ExternalLink, Trash2 } from "lucide-react";
import { Badge } from "./Badge";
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
  onDeploy?: () => void;
  onOpen?: () => void;
  onRetry?: () => void;
  onDelete?: () => void;
  onSettings?: () => void;
}

function StatusSection({
  status,
  progress,
  errorMessage,
  onDeploy,
  onOpen,
  onRetry,
}: Pick<
  AppCardProps,
  "status" | "progress" | "errorMessage" | "onDeploy" | "onOpen" | "onRetry"
>) {
  switch (status) {
    case "running":
      return (
        <div className="flex items-center gap-2 mt-3">
          <Badge variant="live" />
          <button
            onClick={onOpen}
            className="ml-auto px-3 py-1 text-sm font-medium rounded-lg bg-green-500 text-white hover:bg-green-600 transition-colors"
          >
            Open
          </button>
        </div>
      );

    case "failed":
      return (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <Badge variant="failed" />
          </div>
          {errorMessage && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {errorMessage}
            </div>
          )}
          <button
            onClick={onRetry}
            className="px-3 py-1 text-sm font-medium rounded-lg bg-accent text-white hover:bg-accent-hover transition-colors"
          >
            Retry
          </button>
        </div>
      );

    case "deploying":
      return (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <Badge variant="configuring" />
          </div>
          <ProgressBar
            used={progress ?? 0}
            total={100}
            label={`${progress ?? 0}%`}
          />
          <button
            disabled
            className="px-3 py-1 text-sm font-medium rounded-lg bg-gray-300 text-gray-500 cursor-not-allowed"
          >
            Deploying...
          </button>
        </div>
      );

    case "available":
      return (
        <div className="flex items-center gap-3 mt-3">
          <button
            onClick={onDeploy}
            className="px-3 py-1 text-sm font-medium rounded-lg bg-accent text-white hover:bg-accent-hover transition-colors"
          >
            Deploy
          </button>
          <span className="text-sm text-accent hover:underline cursor-pointer">
            Details
          </span>
        </div>
      );

    case "installed":
      return (
        <div className="flex items-center gap-2 mt-3">
          <span className="inline-flex items-center text-xs font-medium text-green-600">
            ✓ Installed
          </span>
          <button
            onClick={onOpen}
            className="ml-auto px-3 py-1 text-sm font-medium rounded-lg border border-green-500 text-green-600 hover:bg-green-50 transition-colors"
          >
            Open
          </button>
        </div>
      );

    case "coming-soon":
      return (
        <div className="mt-3">
          <Badge variant="soon" />
        </div>
      );

    default:
      return null;
  }
}

export function AppCard({
  app,
  status,
  progress,
  errorMessage,
  onDeploy,
  onOpen,
  onRetry,
  onDelete,
  onSettings,
}: AppCardProps) {
  return (
    <div className="border border-card-border rounded-card p-5 bg-white hover:shadow-card transition-shadow duration-200">
      {/* Header: icon + name */}
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-gray-100 flex-shrink-0 overflow-hidden flex items-center justify-center">
          {app.icon ? (
            <img
              src={app.icon}
              alt={`${app.name} icon`}
              className="w-10 h-10 rounded-lg object-cover"
            />
          ) : (
            <span className="text-sm font-medium text-gray-400">
              {app.name.charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-semibold text-gray-900 truncate">
            {app.name}
          </h3>
          <p className="text-sm text-gray-500 line-clamp-2 mt-0.5">
            {app.description}
          </p>
        </div>
      </div>

      {/* Tags */}
      {app.tags && app.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {app.tags.map((tag) => (
            <span
              key={tag}
              className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Size */}
      {app.size && (
        <span className="block text-xs text-gray-400 mt-2">{app.size}</span>
      )}

      {/* Subdomain URL */}
      {app.subdomainUrl && (
        <a
          href={app.subdomainUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-sm text-accent hover:underline truncate mt-2"
        >
          {app.subdomainUrl}
        </a>
      )}

      {/* Status-specific section */}
      <StatusSection
        status={status}
        progress={progress}
        errorMessage={errorMessage}
        onDeploy={onDeploy}
        onOpen={onOpen}
        onRetry={onRetry}
      />

      {/* Action icon buttons row */}
      <div className="flex items-center gap-3 mt-4 pt-3 border-t border-gray-100">
        {onSettings && (
          <button
            onClick={onSettings}
            className="text-gray-400 hover:text-gray-600 cursor-pointer transition-colors"
            aria-label="Settings"
          >
            <Settings size={16} />
          </button>
        )}
        {app.subdomainUrl && (
          <a
            href={app.subdomainUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-gray-400 hover:text-gray-600 cursor-pointer transition-colors"
            aria-label="Open external link"
          >
            <ExternalLink size={16} />
          </a>
        )}
        {onDelete && (
          <button
            onClick={onDelete}
            className="text-gray-400 hover:text-gray-600 cursor-pointer transition-colors"
            aria-label="Delete"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
