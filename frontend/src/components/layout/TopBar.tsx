import { useAuthStore } from "@/stores/authStore";
import { useThemeStore } from "@/stores/themeStore";
import { Breadcrumbs } from "./Breadcrumbs";

interface TopBarProps {
  onMenuToggle: () => void;
}

function SunIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.5}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.5}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z"
      />
    </svg>
  );
}

function HamburgerIcon() {
  return (
    <svg
      className="h-6 w-6"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.5}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
      />
    </svg>
  );
}

export function TopBar({ onMenuToggle }: TopBarProps) {
  const { user } = useAuthStore();
  const { mode, toggle } = useThemeStore();

  return (
    <header className="fixed top-0 right-0 left-0 md:left-64 z-20 h-16 bg-surface/80 backdrop-blur-glass border-b border-border flex items-center justify-between px-4 md:px-6">
      {/* Left section: hamburger (mobile) + breadcrumbs */}
      <div className="flex items-center gap-3">
        {/* Hamburger button - visible only on mobile */}
        <button
          onClick={onMenuToggle}
          className="md:hidden p-2 rounded-button text-content-secondary hover:text-content-primary hover:bg-surface-elevated transition-colors"
          aria-label="Toggle navigation menu"
        >
          <HamburgerIcon />
        </button>

        {/* Breadcrumbs */}
        <Breadcrumbs />
      </div>

      {/* Right section: theme toggle + user info */}
      <div className="flex items-center gap-3">
        {/* Theme toggle */}
        <button
          onClick={toggle}
          className="p-2 rounded-button text-content-secondary hover:text-content-primary hover:bg-surface-elevated transition-colors"
          aria-label={`Switch to ${mode === "dark" ? "light" : "dark"} mode`}
        >
          {mode === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>

        {/* User email */}
        {user && (
          <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-border">
            <div className="h-7 w-7 rounded-full bg-accent/20 flex items-center justify-center">
              <span className="text-caption font-medium text-accent">
                {user.email.charAt(0).toUpperCase()}
              </span>
            </div>
            <span className="text-body-sm text-content-secondary truncate max-w-[150px]">
              {user.email}
            </span>
          </div>
        )}
      </div>
    </header>
  );
}
