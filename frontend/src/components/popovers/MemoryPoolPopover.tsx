import { useEffect, useRef } from "react";
import { formatMemoryGauge } from "@/lib/utils";

export interface MemoryPoolPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  ramUsedGb: number;
  ramTotalGb: number;
  slots: {
    lite: { used: number; max: "∞" };
    medium: { used: number; max: number };
    aiStudio: { used: number; max: number };
  };
}

export function MemoryPoolPopover({
  isOpen,
  onClose,
  ramUsedGb,
  ramTotalGb,
  slots,
}: MemoryPoolPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);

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
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const usagePercent =
    ramTotalGb > 0 ? Math.min((ramUsedGb / ramTotalGb) * 100, 100) : 0;

  // Convert GB to MB for formatMemoryGauge
  const gaugeLabel = formatMemoryGauge(ramUsedGb * 1024, ramTotalGb * 1024);

  return (
    <div
      ref={popoverRef}
      className="absolute right-0 top-full mt-2 bg-white rounded-xl shadow-elevated p-5 border border-gray-200 min-w-[320px] animate-fade-in animate-slide-down z-50"
      role="dialog"
      aria-label="Memory Pool Status"
    >
      {/* Title */}
      <p className="uppercase text-xs tracking-wider text-gray-500 font-medium">
        Dedicated Server Status
      </p>
      <h3 className="text-lg font-semibold text-gray-900 mt-1">
        Your Memory Pool
      </h3>

      {/* RAM Gauge */}
      <div className="mt-4">
        <div className="bg-gray-200 rounded-full h-3 w-full overflow-hidden">
          <div
            className="bg-accent h-3 rounded-full transition-all duration-300"
            style={{ width: `${usagePercent}%` }}
          />
        </div>
        <p className="text-sm text-gray-600 mt-1.5">{gaugeLabel}</p>
      </div>

      {/* APP SLOTS Table */}
      <div className="mt-5">
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">
          App Slots
        </p>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-700">Lite</span>
            <span className="text-gray-900 font-medium">
              {slots.lite.used} / {slots.lite.max}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-700">Medium</span>
            <span className="text-gray-900 font-medium">
              {slots.medium.used} / {slots.medium.max}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-700">AI Studio</span>
            <span className="text-gray-900 font-medium">
              {slots.aiStudio.used} / {slots.aiStudio.max}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
