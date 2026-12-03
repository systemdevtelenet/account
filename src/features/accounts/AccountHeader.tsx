"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Menu, Moon, Sun } from "lucide-react";
import useCurrentRole from "../auth/useCurrentRole";
import useDashboardTheme, {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
} from "../dashboard/useDashboardTheme";
import { clearClientDataCache } from "../workforce/useLiveWorkforceResource";
import UserAvatar from "../../components/UserAvatar";

type HeaderProps = {
  initialDarkMode?: boolean;
  onMenuClick?: () => void;
  menuExpanded?: boolean;
};

/** Renders account-page header controls for navigation, search, theme, and the signed-in user. */
export default function AccountHeader({
  initialDarkMode = false,
  onMenuClick,
  menuExpanded = false,
}: HeaderProps) {
  const { roleLabel, displayName, email, avatarUrl, initials } = useCurrentRole();
  const router = useRouter();
  const darkMode = useDashboardTheme(initialDarkMode);
  const [profileOpen, setProfileOpen] = useState(false);

  /** Signs out the current user and returns the browser to the login screen. */
  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearClientDataCache();
    router.replace("/login");
    router.refresh();
  };

  /** Toggles theme between its available UI states. */
  const toggleTheme = () => {
    const nextTheme = darkMode ? "light" : "dark";

    // Keep local storage, the cookie, and document styles in sync so the
    // selected theme survives refreshes without waiting for a server render.
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    document.cookie = `${THEME_STORAGE_KEY}=${nextTheme}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  return (
    <header className="account-header relative z-30 flex items-center justify-between">
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          className="account-sidebar-toggle grid h-10 w-10 place-items-center rounded-lg"
          aria-label={menuExpanded ? "Close navigation" : "Open navigation"}
          aria-controls="account-sidebar"
          aria-expanded={menuExpanded}
          onClick={onMenuClick}
        >
          <Menu aria-hidden="true" size={21} />
        </button>
        <div className="text-[15px] sm:text-xl">
          Accounts
        </div>
      </div>

      <div className="relative flex items-center gap-1.5 sm:gap-2.5">
        <button
          type="button"
          aria-pressed={darkMode}
          className="hidden h-10 w-10 place-items-center rounded-full bg-[var(--color-brand-soft-20)] transition-colors hover:bg-white/15 sm:grid"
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
          className="flex h-[39px] items-center gap-2 rounded-[28px] border py-1 pr-2 pl-1 font-bold transition-colors sm:h-[45px] sm:gap-[11px] sm:pr-[13px]"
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
              className={`block bg-transparent py-1 text-[13px] ${darkMode ? "text-[var(--color-ink-dark)]" : "text-[var(--color-ink-menu)]"}`}
            >
              Account settings
            </button>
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
