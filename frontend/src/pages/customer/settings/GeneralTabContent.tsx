import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "@/stores/authStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { ROUTES } from "@/lib/constants";

export default function GeneralTabContent() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const workspace = useWorkspaceStore((s) => s.workspace);
  const addToast = useNotificationStore((s) => s.addToast);
  const navigate = useNavigate();

  // Profile form state
  const [name, setName] = useState(user?.email?.split("@")[0] ?? "");
  const [workspaceName, setWorkspaceName] = useState(workspace?.slug ?? "");

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const passwordMismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;
  const passwordFieldsEmpty =
    !currentPassword || !newPassword || !confirmPassword;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    // Stub: show success toast
    addToast({ type: "success", message: "Profile updated successfully." });
  };

  const handleUpdatePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordMismatch) return;
    // Stub: show success toast
    addToast({ type: "success", message: "Password updated successfully." });
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handleSignOut = () => {
    logout();
    navigate(ROUTES.LOGIN);
  };

  return (
    <div className="space-y-8">
      {/* Profile Section */}
      <section>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Profile</h2>
        <form onSubmit={handleSaveProfile} className="max-w-md space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="py-2.5 px-3 rounded-lg border border-gray-200 text-sm w-full focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Email
            </label>
            <input
              type="email"
              value={user?.email ?? ""}
              readOnly
              className="py-2.5 px-3 rounded-lg border border-gray-200 text-sm w-full bg-gray-50 cursor-not-allowed text-gray-500"
            />
            <p className="text-xs text-gray-400 mt-1">
              Contact support to change email.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Workspace name
            </label>
            <input
              type="text"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              className="py-2.5 px-3 rounded-lg border border-gray-200 text-sm w-full focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
          </div>

          <button
            type="submit"
            className="bg-accent text-white px-4 py-2 rounded-lg text-sm font-medium mt-4 hover:bg-accent/90 transition-colors"
          >
            Save Changes
          </button>
        </form>
      </section>

      {/* Password Section */}
      <section>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Password</h2>
        <form onSubmit={handleUpdatePassword} className="max-w-md space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Current password
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="py-2.5 px-3 rounded-lg border border-gray-200 text-sm w-full focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              New password
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="py-2.5 px-3 rounded-lg border border-gray-200 text-sm w-full focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Confirm new password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="py-2.5 px-3 rounded-lg border border-gray-200 text-sm w-full focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
            {passwordMismatch && (
              <p className="text-xs text-red-500 mt-1">
                Passwords do not match.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={passwordFieldsEmpty || passwordMismatch}
            className="bg-accent text-white px-4 py-2 rounded-lg text-sm font-medium mt-4 hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Update password
          </button>
        </form>
      </section>

      {/* Early Access Section */}
      <section>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          Early Access
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Waiting list card */}
          <div className="border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-medium text-gray-900">
                Waiting list
              </h3>
              <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                ACCESS GRANTED
              </span>
            </div>
            <p className="text-xs text-gray-500">
              You have early access to the Shoal platform.
            </p>
          </div>

          {/* Referrals card */}
          <div className="border border-gray-200 rounded-xl p-4">
            <h3 className="text-sm font-medium text-gray-900 mb-2">
              Referrals
            </h3>
            <p className="text-xs text-gray-500 mb-2">
              Share your link and invite others to Shoal.
            </p>
            <p className="text-xs text-accent font-medium break-all">
              https://shoal.ai/invite/{user?.id?.slice(0, 8) ?? "abc123"}
            </p>
          </div>
        </div>
      </section>

      {/* Danger Zone */}
      <section>
        <h2 className="text-lg font-semibold text-red-600 mb-4">Danger zone</h2>
        <div className="border border-red-200 bg-red-50 rounded-xl p-4">
          <p className="text-sm text-gray-600">
            Sign out of this browser session. Your workspace and credits stay
            intact.
          </p>
          <button
            onClick={handleSignOut}
            className="border border-red-300 text-red-600 hover:bg-red-100 px-4 py-2 rounded-lg text-sm font-medium mt-3 transition-colors"
          >
            Sign out
          </button>
        </div>
      </section>
    </div>
  );
}
