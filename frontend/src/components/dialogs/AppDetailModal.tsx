import { X, Server, Tag, Layers } from "lucide-react";
import type { CatalogEntry } from "@/types/api";

interface AppDetailModalProps {
  app: CatalogEntry;
  isOpen: boolean;
  onClose: () => void;
  onDeploy?: () => void;
  isInstalled?: boolean;
}

export function AppDetailModal({
  app,
  isOpen,
  onClose,
  onDeploy,
  isInstalled,
}: AppDetailModalProps) {
  if (!isOpen) return null;

  // Parse long_description into bullet points (split by newlines or periods)
  const features = app.long_description
    ? app.long_description
        .split(/\n|(?<=\.)\s/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    : [];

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
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-2xl p-6 max-w-lg w-full mx-4 shadow-xl max-h-[80vh] overflow-y-auto">
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1 text-gray-400 hover:text-gray-600"
        >
          <X size={20} />
        </button>

        {/* Header */}
        <div className="flex items-start gap-4 mb-5">
          <div className="w-14 h-14 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0">
            {app.logo_url ? (
              <img
                src={app.logo_url}
                alt={app.app_name}
                className="w-14 h-14 rounded-xl object-cover"
              />
            ) : (
              <span className="text-xl font-bold text-gray-400">
                {app.app_name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">{app.app_name}</h2>
            <p className="text-sm text-gray-500 mt-1">{app.description}</p>
          </div>
        </div>

        {/* Meta info */}
        <div className="flex flex-wrap gap-2 mb-5">
          <span
            className={`text-xs font-medium px-2.5 py-1 rounded-full ${tierColor}`}
          >
            {tierLabel}
          </span>
          <span className="text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded-full capitalize">
            {app.category}
          </span>
          <span className="text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded-full">
            Open source
          </span>
        </div>

        {/* Details grid */}
        <div className="grid grid-cols-3 gap-4 mb-6 p-4 bg-gray-50 rounded-xl">
          <div className="flex items-center gap-2">
            <Server size={14} className="text-gray-400" />
            <div>
              <p className="text-xs text-gray-400">Memory</p>
              <p className="text-sm font-medium text-gray-900">
                {app.memory_mb} MB
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Tag size={14} className="text-gray-400" />
            <div>
              <p className="text-xs text-gray-400">Image</p>
              <p className="text-sm font-medium text-gray-900 truncate">
                {app.docker_image}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Layers size={14} className="text-gray-400" />
            <div>
              <p className="text-xs text-gray-400">Tag</p>
              <p className="text-sm font-medium text-gray-900">
                {app.image_tag}
              </p>
            </div>
          </div>
        </div>

        {/* Features / Benefits */}
        {features.length > 0 && (
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">
              Key Benefits
            </h3>
            <ul className="space-y-2">
              {features.map((feature, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 text-sm text-gray-600"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-accent mt-1.5 flex-shrink-0" />
                  {feature}
                </li>
              ))}
            </ul>
          </div>
        )}

        {features.length === 0 && (
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-gray-900 mb-3">
              Key Benefits
            </h3>
            <ul className="space-y-2">
              <li className="flex items-start gap-2 text-sm text-gray-600">
                <span className="w-1.5 h-1.5 rounded-full bg-accent mt-1.5 flex-shrink-0" />
                Self-hosted, open-source solution
              </li>
              <li className="flex items-start gap-2 text-sm text-gray-600">
                <span className="w-1.5 h-1.5 rounded-full bg-accent mt-1.5 flex-shrink-0" />
                Deployed on your dedicated server
              </li>
              <li className="flex items-start gap-2 text-sm text-gray-600">
                <span className="w-1.5 h-1.5 rounded-full bg-accent mt-1.5 flex-shrink-0" />
                One-click installation via Shoal
              </li>
              <li className="flex items-start gap-2 text-sm text-gray-600">
                <span className="w-1.5 h-1.5 rounded-full bg-accent mt-1.5 flex-shrink-0" />
                Automatic HTTPS and subdomain
              </li>
            </ul>
          </div>
        )}

        {/* Action button */}
        {!isInstalled && onDeploy && app.status === "production" && (
          <button
            onClick={() => {
              onDeploy();
              onClose();
            }}
            className="w-full py-3 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
          >
            Deploy {app.app_name}
          </button>
        )}
        {isInstalled && (
          <div className="w-full py-3 rounded-lg bg-green-50 text-green-700 text-sm font-medium text-center">
            ✓ Already installed
          </div>
        )}
        {app.status === "coming-soon" && (
          <div className="w-full py-3 rounded-lg bg-amber-50 text-amber-700 text-sm font-medium text-center">
            Coming Soon
          </div>
        )}
      </div>
    </div>
  );
}
