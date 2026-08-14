import { useUIStore, type SettingsTab } from "@/stores/uiStore";
import BillingTab from "./BillingTab";
import GeneralTabContent from "./settings/GeneralTabContent";
import AIUsageTab from "./AIUsageTab";

const TABS: { id: SettingsTab; label: string; subText: string }[] = [
  { id: "general", label: "General", subText: "Profile & workspace" },
  { id: "billing", label: "Billing & Plans", subText: "Plan, packs, invoices" },
  { id: "ai-usage", label: "AI Usage", subText: "Credits & ledger" },
];

export default function SettingsPage() {
  const activeTab = useUIStore((s) => s.activeSettingsTab);
  const setActiveTab = useUIStore((s) => s.setActiveSettingsTab);

  return (
    <div className="flex flex-col md:flex-row min-h-full">
      {/* Left tab sidebar — horizontal on mobile, vertical on md+ */}
      <div className="w-full md:w-64 md:pr-8 md:border-r border-b md:border-b-0 border-gray-100 pb-4 md:pb-0 mb-6 md:mb-0">
        <h1 className="text-2xl font-bold text-gray-900 mb-4 md:mb-6">
          Settings
        </h1>
        <nav className="flex md:flex-col gap-1 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-shrink-0 md:block md:w-full text-left py-2.5 px-3 rounded-md text-sm transition-colors ${
                activeTab === tab.id
                  ? "bg-gray-100 text-gray-900 font-medium"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <span className="block">{tab.label}</span>
              <span className="hidden md:block text-xs text-gray-400 mt-0.5">
                {tab.subText}
              </span>
            </button>
          ))}
        </nav>
      </div>

      {/* Right content panel */}
      <div className="flex-1 md:pl-8">
        {activeTab === "general" && <GeneralTabContent />}
        {activeTab === "billing" && <BillingTab />}
        {activeTab === "ai-usage" && <AIUsageTab />}
      </div>
    </div>
  );
}
