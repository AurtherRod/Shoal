import { useEffect, useRef } from "react";
import { Sparkles } from "lucide-react";

export interface WhatsNewModalProps {
  isOpen: boolean;
  onDismiss: () => void;
  buildNumber: string;
  changes: string[];
}

export function WhatsNewModal({
  isOpen,
  onDismiss,
  buildNumber,
  changes,
}: WhatsNewModalProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = "whats-new-title";

  // Focus the "Got it" button when modal opens
  useEffect(() => {
    if (isOpen) {
      buttonRef.current?.focus();
    }
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onDismiss();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onDismiss]);

  // Focus trap: keep focus within modal (only one focusable element)
  useEffect(() => {
    if (!isOpen) return;

    function handleTab(event: KeyboardEvent) {
      if (event.key === "Tab") {
        event.preventDefault();
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("keydown", handleTab);
    return () => document.removeEventListener("keydown", handleTab);
  }, [isOpen]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onDismiss}
        aria-hidden="true"
      />

      {/* Modal */}
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative bg-white rounded-2xl p-6 max-w-md w-full mx-4 shadow-elevated animate-fade-in animate-slide-up"
      >
        {/* Header icon */}
        <Sparkles className="w-6 h-6 text-accent" aria-hidden="true" />

        {/* Build number */}
        <p className="text-xs text-gray-400 font-mono mt-2">
          Build {buildNumber}
        </p>

        {/* Title */}
        <h2 id={titleId} className="text-xl font-semibold text-gray-900 mt-3">
          What's new
        </h2>

        {/* Changes list */}
        <ul className="list-disc list-inside text-sm text-gray-600 space-y-2 mt-4">
          {changes.map((change, index) => (
            <li key={index}>{change}</li>
          ))}
        </ul>

        {/* Got it button */}
        <button
          ref={buttonRef}
          type="button"
          className="w-full mt-6 bg-accent text-white rounded-lg py-2.5 font-medium hover:bg-accent-hover transition-colors"
          onClick={onDismiss}
        >
          Got it
        </button>
      </div>
    </div>
  );
}
