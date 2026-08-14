import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { useAuthStore } from "@/stores/authStore";

export interface UserMenuPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  user: {
    name: string;
    email: string;
  };
}

export function UserMenuPopover({
  isOpen,
  onClose,
  user,
}: UserMenuPopoverProps) {
  const navigate = useNavigate();
  const popoverRef = useRef<HTMLDivElement>(null);
  const logout = useAuthStore((state) => state.logout);

  // Close on click outside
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
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function handleSignOut() {
    logout();
    navigate("/login");
  }

  function handleNavigate(path: string) {
    navigate(path);
    onClose();
  }

  return (
    <div
      ref={popoverRef}
      className="absolute right-0 top-full mt-2 bg-white rounded-xl shadow-elevated border border-gray-200 min-w-[240px] p-4 animate-fade-in animate-slide-down z-50"
    >
      {/* User info section */}
      <div className="pb-3 border-b border-gray-100">
        <p className="font-medium text-sm text-gray-900">{user.name}</p>
        <p className="text-xs text-gray-500">{user.email}</p>
      </div>

      {/* Links section */}
      <div className="py-2">
        <button
          type="button"
          onClick={() => handleNavigate("/settings")}
          className="block w-full text-left py-2 px-1 text-sm text-gray-700 hover:text-gray-900"
        >
          Settings
        </button>
        <button
          type="button"
          onClick={() => handleNavigate("/waiting-list")}
          className="flex items-center gap-2 w-full text-left py-2 px-1 text-sm text-gray-700 hover:text-gray-900"
        >
          Waiting list
          <Badge variant="access-granted" />
        </button>
        <button
          type="button"
          onClick={() => handleNavigate("/referrals")}
          className="block w-full text-left py-2 px-1 text-sm text-gray-700 hover:text-gray-900"
        >
          Referrals
        </button>
      </div>

      {/* Sign out section */}
      <div className="pt-2 border-t border-gray-100">
        <button
          type="button"
          onClick={handleSignOut}
          className="block w-full text-left py-2 px-1 text-sm text-red-600 hover:text-red-700 cursor-pointer"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
