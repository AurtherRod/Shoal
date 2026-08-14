/**
 * Billing & Plans tab content for the Settings page.
 * Displays current plan, credit packs, and billing history.
 */

const CREDIT_PACKS = [
  { name: "Light", credits: "3,500", price: "$5" },
  { name: "Standard", credits: "8,500", price: "$10" },
  { name: "Pro", credits: "22,000", price: "$25" },
];

interface BillingEntry {
  date: string;
  description: string;
  amount: string;
  status: string;
}

// Static mock data — empty for now
const billingHistory: BillingEntry[] = [];

export default function BillingTab() {
  return (
    <div className="space-y-8">
      {/* Current Plan Card */}
      <div className="border border-gray-200 rounded-xl p-6">
        <div className="flex items-center gap-3">
          <span className="text-xs uppercase tracking-wider text-gray-400 font-medium">
            CURRENT PLAN
          </span>
          <span className="text-xs bg-green-100 text-green-700 rounded-full px-2 py-0.5 font-medium">
            ✓ ACTIVE
          </span>
        </div>
        <h3 className="text-xl font-semibold text-gray-900 mt-2">
          Starter Plan
        </h3>
        <p className="text-lg text-gray-600">$29/month</p>
        <p className="text-sm text-gray-500 mt-1">
          Everything you need to get started with Shoal AI.
        </p>
        <p className="text-sm text-gray-500 mt-2">
          Dedicated server · 16 GB RAM for apps, 10 credits daily + 22,000 /
          month.
        </p>
        <button className="border border-gray-300 text-gray-600 hover:bg-gray-50 px-4 py-2 rounded-lg text-sm font-medium mt-4 transition-colors">
          Switch to Free
        </button>
      </div>

      {/* Credit Packs Section */}
      <div>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900">Credit packs</h3>
          <a
            href="#"
            className="text-sm text-accent hover:underline"
            onClick={(e) => e.preventDefault()}
          >
            Quick buy
          </a>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          One-time packs add to your chat and agent wallet.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {CREDIT_PACKS.map((pack) => (
            <div
              key={pack.name}
              className="border border-gray-200 rounded-xl p-4 text-center"
            >
              <p className="text-lg font-bold text-gray-900">{pack.credits}</p>
              <p className="text-sm font-medium text-gray-600">{pack.name}</p>
              <p className="text-sm text-gray-500">{pack.price}</p>
              <button className="text-sm text-accent font-medium hover:underline mt-2">
                Buy
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Billing History */}
      <div>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">
          Billing history
        </h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-gray-400 uppercase tracking-wider text-xs border-b">
              <th className="text-left pb-2 font-medium">Date</th>
              <th className="text-left pb-2 font-medium">Description</th>
              <th className="text-left pb-2 font-medium">Amount</th>
              <th className="text-left pb-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {billingHistory.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="text-sm text-gray-400 py-8 text-center"
                >
                  No billing activity yet.
                </td>
              </tr>
            ) : (
              billingHistory.map((entry, i) => (
                <tr key={i} className="border-b border-gray-100">
                  <td className="py-3 text-gray-700">{entry.date}</td>
                  <td className="py-3 text-gray-700">{entry.description}</td>
                  <td className="py-3 text-gray-700">{entry.amount}</td>
                  <td className="py-3 text-gray-700">{entry.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
