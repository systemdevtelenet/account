"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ChevronDown, Moon, Sun } from "lucide-react";
import useCurrentRole from "../features/auth/useCurrentRole";
import useDashboardTheme, {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
} from "../features/dashboard/useDashboardTheme";
import { clearClientDataCache } from "../features/workforce/useLiveWorkforceResource";
import UserAvatar from "./UserAvatar";

type HeaderProps = {
  initialDarkMode?: boolean;
};

// Render the portal header and manage its search, theme, and profile controls.
export default function Header({ initialDarkMode = false }: HeaderProps) {
  // Get the current user's role details for the profile control.
  const { roleLabel, displayName, email, avatarUrl, initials } = useCurrentRole();
  // Use the router to navigate after a successful sign-out request.
  const router = useRouter();
  // Subscribe to browser theme changes; use the initial value during server rendering.
  const darkMode = useDashboardTheme(initialDarkMode);
  // Track visibility of the profile menu.
  const [profileOpen, setProfileOpen] = useState(false);

  // Sign out the user, navigate to login, and refresh the current route.
  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearClientDataCache();
    router.replace("/login");
    router.refresh();
  };

  // Toggle the active theme and persist it for future visits.
  const toggleTheme = () => {
    // Select the theme opposite to the current setting.
    const nextTheme = darkMode ? "light" : "dark";

    // Store the preference in both browser storage mechanisms.
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    document.cookie = `${THEME_STORAGE_KEY}=${nextTheme}; Path=/; Max-Age=31536000; SameSite=Lax`;
    // Update document styling immediately, then notify theme subscribers.
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  // Render the brand and all header controls and their conditional panels.
  return (
    <header className="portal-header fixed inset-x-0 top-0 z-[300] flex h-[72px] items-center justify-between px-4 sm:h-[84px] sm:px-6 xl:px-8">
      <div className="flex items-center gap-3 sm:gap-4">
        <div className="grid h-[45px] w-[45px] shrink-0 place-items-center overflow-hidden rounded-full bg-white text-[var(--color-brand-bright)] shadow-[0_4px_12px_var(--color-brand-tint)] sm:h-[57px] sm:w-[57px]">
          <Image
            src="/ctnp-logo.png"
            alt="CTNP logo"
            width={40}
            height={40}
            className="h-8 w-8 rounded-full sm:h-10 sm:w-10"
          />
        </div>
        <div className="text-[15px] sm:text-xl">
          Operation System
        </div>
      </div>

      <div className="relative flex items-center gap-1.5 sm:gap-2.5">
        <button
          type="button"
          aria-pressed={darkMode}
          className="hidden h-10 w-10 place-items-center rounded-full bg-[var(--color-brand-control)] transition-colors hover:bg-white/15 sm:grid"
          aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          onClick={toggleTheme}
        >
          {darkMode ? (
            <Sun aria-hidden="true" size={24} />
          ) : (
            <Moon aria-hidden="true" size={24} />
          )}
        </button>

        <button
          type="button"
          aria-label={`Account menu for ${displayName}`}
          aria-expanded={profileOpen}
          className={`flex h-[39px] items-center gap-2 rounded-[28px] border py-1 pr-2 pl-1 font-bold transition-colors sm:h-[45px] sm:gap-[11px] sm:pr-[13px] ${
            darkMode
              ? "border-white/15 bg-[var(--color-panel-dark)] text-white"
              : "border-transparent bg-[var(--color-control-paper)] text-[var(--color-night-soft)]"
          }`}
          onClick={() => setProfileOpen(!profileOpen)}
        >
          <UserAvatar avatarUrl={avatarUrl} initials={initials} />
          <span className="hidden max-w-32 truncate sm:inline">{displayName}</span>
          <ChevronDown aria-hidden="true" className="ml-1 sm:ml-2" size={12} />
        </button>

        {profileOpen && (
          <div
            className={`account-menu absolute top-[53px] right-0 z-50 min-w-40 rounded-[10px] px-[18px] py-3.5 text-[13px] leading-8 shadow-[0_8px_25px_var(--color-shadow-menu)] ${darkMode ? "bg-[var(--color-panel-dark)] text-[var(--color-ink-dark)]" : "bg-white text-[var(--color-ink-menu)]"}`}
          >
            <strong className="block leading-5">{displayName}</strong>
            <small
              className={`mt-[3px] block text-[11px] leading-4 ${darkMode ? "text-[var(--color-muted-dark)]" : "text-[var(--color-muted-3)]"}`}
            >
              {email ? `${email} · ${roleLabel}` : roleLabel}
            </small>
            <hr
              className={`my-2.5 border-0 border-t ${darkMode ? "border-[var(--color-rule-menu)]" : "border-[var(--color-rule-row-2)]"}`}
            />
            <button
              type="button"
              onClick={handleSignOut}
              className={`block bg-transparent py-1 text-[13px] ${darkMode ? "text-[var(--color-ink-dark)]" : "text-[var(--color-ink-menu)]"}`}
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
