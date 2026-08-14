import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useCreditStore } from "@/stores/creditStore";
import { formatTimeRemaining } from "@/lib/utils";

interface PurchaseOption {
  name: string;
  credits: string;
  price: string;
}

const PURCHASE_OPTIONS: PurchaseOption[] = [
  { name: "Light", credits: "3,500", price: "$5" },
  { name: "Standard", credits: "8,500", price: "$10" },
  { name: "Pro", credits: "22,000", price: "$25" },
];

function typeBadgeClasses(type: "daily" | "agent" | "chat"): string {
  switch (type) {
    case "daily":
      return "bg-blue-100 text-blue-700";
    case "agent":
      return "bg-purple-100 text-purple-700";
    case "chat":
      return "bg-green-100 text-green-700";
  }
}

function typeLabel(type: "daily" | "agent" | "chat"): string {
  switch (type) {
    case "daily":
      return "Daily";
    case "agent":
      return "Agent";
    case "chat":
      return "Chat";
  }
}

export default function AIUsageTab() {
  const {
    balance,
    dailyUsed,
    dailyLimit,
    planTotal,
    bonusTotal,
    resetTime,
    activity,
    fetchCredits,
    fetchActivity,
  } = useCreditStore();

  const [showPurchaseModal, setShowPurchaseModal] = useState(false);

  useEffect(() => {
    fetchCredits();
    fetchActivity();
  }, [fetchCredits, fetchActivity]);

  const resetTimeFormatted = resetTime
    ? formatTimeRemaining(new Date(resetTime), new Date())
    : "—";

  return (
    <div className="space-y-8">
      {/* Credits balance card */}
      <div className="border border-gray-200 rounded-xl p-6">
        <p className="text-xs uppercase tracking-wider text-gray-400 font-medium">
          Credits balance
        </p>
        <p className="text-4xl font-bold text-gray-900 mt-2">
          {balance.toLocaleString()}
        </p>

        {/* Breakdown */}
        <div className="mt-4 space-y-2">
          <p className="text-sm text-gray-600">
            Daily credits: {dailyUsed} / {dailyLimit} day
          </p>
          <p className="text-sm text-gray-600">
            Plan &amp; packs: {planTotal.toLocaleString()} total
          </p>
          <p className="text-sm text-gray-600">
            Bonuses: {bonusTotal.toLocaleString()} total
          </p>
          <p className="text-sm text-gray-500">
            Daily credits reset in {resetTimeFormatted}
          </p>
        </div>

        {/* Buy credits button */}
        <button
          type="button"
          className="mt-4 bg-accent text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-accent-hover transition-colors"
          onClick={() => setShowPurchaseModal(true)}
        >
          Buy credits
        </button>
      </div>

      {/* Credit activity table */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          Credit activity
        </h2>

        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-wider text-gray-400 border-b">
              <th className="text-left pb-2 font-medium">Date &amp; Time</th>
              <th className="text-left pb-2 font-medium">Type</th>
              <th className="text-left pb-2 font-medium">Details</th>
              <th className="text-right pb-2 font-medium">Credits</th>
            </tr>
          </thead>
          <tbody>
            {activity.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="py-8 text-center text-gray-400 text-sm"
                >
                  No credit activity yet.
                </td>
              </tr>
            ) : (
              activity.map((entry) => (
                <tr key={entry.id} className="py-3 border-b border-gray-100">
                  <td className="py-3 text-gray-600">
                    {new Date(entry.date).toLocaleString()}
                  </td>
                  <td className="py-3">
                    <span
                      className={`text-xs rounded-full px-2 py-0.5 ${typeBadgeClasses(entry.type)}`}
                    >
                      {typeLabel(entry.type)}
                    </span>
                  </td>
                  <td className="py-3 text-gray-600">{entry.details}</td>
                  <td
                    className={`py-3 text-right ${
                      entry.amount >= 0 ? "text-green-600" : "text-red-500"
                    }`}
                  >
                    {entry.amount >= 0 ? `+${entry.amount}` : entry.amount}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Purchase modal */}
      {showPurchaseModal && (
        <PurchaseModal onClose={() => setShowPurchaseModal(false)} />
      )}
    </div>
  );
}

function PurchaseModal({ onClose }: { onClose: () => void }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = "purchase-credits-title";

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal dialog */}
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative bg-white rounded-2xl p-6 max-w-md w-full mx-4 shadow-elevated animate-fade-in animate-slide-up"
      >
        {/* Sparkle icon */}
        <Sparkles className="w-6 h-6 text-accent" aria-hidden="true" />

        {/* Title */}
        <h2 id={titleId} className="text-xl font-semibold text-gray-900 mt-3">
          Buy credits
        </h2>

        {/* Subtitle */}
        <p className="text-sm text-gray-500 mt-1">
          Top up your wallet for chat and agent work.
        </p>

        {/* Options */}
        <div className="mt-6">
          {PURCHASE_OPTIONS.map((option, idx) => (
            <div
              key={option.name}
              className={`flex justify-between items-center py-3 ${
                idx < PURCHASE_OPTIONS.length - 1
                  ? "border-b border-gray-100"
                  : ""
              }`}
            >
              <div>
                <p className="text-sm font-medium text-gray-900">
                  {option.name}
                </p>
                <p className="text-xs text-gray-500">
                  {option.credits} credits · {option.price}
                </p>
              </div>
              <a
                href="#"
                className="text-accent text-sm font-medium hover:underline"
                onClick={(e) => e.preventDefault()}
              >
                Buy →
              </a>
            </div>
          ))}
        </div>

        {/* Close button */}
        <button
          type="button"
          className="w-full mt-6 border border-gray-200 text-gray-600 rounded-lg py-2.5 font-medium hover:bg-gray-50 transition-colors"
          onClick={onClose}
        >
          Close
        </button>
      </div>
    </div>
  );
}
