"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { usePathname } from "next/navigation";
import useCurrentRole from "../features/auth/useCurrentRole";
import {
  ArrowLeft,
  BarChart3,
  Home,
  LogOut,
  Settings,
  UsersRound,
} from "lucide-react";
import UserAvatar from "./UserAvatar";
import { clearClientDataCache } from "../features/workforce/useLiveWorkforceResource";

/**
 * Shared navigation for every account dashboard route.
 * Keeping this in one component prevents account pages from drifting apart.
 */
type AccountSidebarProps = {
  darkMode: boolean;
  collapsed?: boolean;
  mobileOpen?: boolean;
  onClose?: () => void;
};

/** Draws a compact signal icon with the familiar red, amber, and green lights. */
function TrafficLightIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" className="shrink-0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="1.5" width="8" height="21" rx="2.2" />
      <path d="M8 2.7H2.5v2.5A4.8 4.8 0 0 0 7.3 10M16 2.7h5.5v2.5a4.8 4.8 0 0 1-4.8 4.8M8 9.5H2.5V12a4.8 4.8 0 0 0 4.8 4.8M16 9.5h5.5V12a4.8 4.8 0 0 1-4.8 4.8M8 16.3H2.5v2.5a4.8 4.8 0 0 0 4.8 4.8M16 16.3h5.5v2.5a4.8 4.8 0 0 1-4.8 4.8" />
      <circle cx="12" cy="5.2" r="2.2" />
      <circle cx="12" cy="12" r="2.2" />
      <circle cx="12" cy="18.8" r="2.2" />
      <circle cx="8.9" cy="3" r="0.35" fill="currentColor" />
      <circle cx="15.1" cy="3" r="0.35" fill="currentColor" />
      <circle cx="8.9" cy="21" r="0.35" fill="currentColor" />
      <circle cx="15.1" cy="21" r="0.35" fill="currentColor" />
    </svg>
  );
}

/** Renders account navigation, highlights the active section, and exposes the responsive sidebar controls. */
export default function AccountSidebar({
  darkMode,
  collapsed = false,
  mobileOpen = false,
  onClose,
}: AccountSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { isSingleAccountTeamLead, displayName, roleLabel, avatarUrl, initials } = useCurrentRole();
  const hideHomeLink = isSingleAccountTeamLead;
  // Account routes use either a fixed three-segment path or a dynamic account ID.
  // Preserve the correct root depth so every navigation destination stays in
  // the current account, regardless of which subsection is currently open.
  const accountPathDepth = pathname.startsWith("/dashboard/accounts/")
    ? 4
    : 3;
  // Remove any subsection segments before composing the sidebar destinations.
  const accountBasePath = pathname
    .split("/")
    .slice(0, accountPathDepth)
    .join("/");
  // Build all destinations from the same root to keep desktop and mobile links aligned.
  const overviewPath = accountBasePath;
  const separationPath = `${accountBasePath}/separation-analysis`;
  const trafficLightsPath = `${accountBasePath}/traffic-lights`;
  const rosterPath = `${accountBasePath}/roster-list`;
  const settingsPath = `${accountBasePath}/settings`;
  const isOverviewActive = pathname === overviewPath;
  const isSeparationActive = pathname === separationPath;
  const isTrafficLightsActive = pathname === trafficLightsPath;
  const isRosterActive = pathname === rosterPath;
  const isSettingsActive = pathname === settingsPath;

  /** Signs out the current user and returns the browser to the login screen. */
  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearClientDataCache();
    router.replace("/login");
    router.refresh();
  };

  return (
    <>
      {/* The backdrop is controlled by the mobile drawer styles and state. */}
      <button
        type="button"
        className="account-sidebar-backdrop"
        aria-label="Close account navigation"
        aria-hidden={!mobileOpen}
        tabIndex={mobileOpen ? 0 : -1}
        onClick={onClose}
      />
      <aside
        id="account-sidebar"
        // CSS reads this attribute to switch between expanded and collapsed layouts.
        data-collapsed={collapsed}
        className="account-sidebar fixed inset-y-0 left-0 z-40 hidden w-[220px] flex-col border-r px-4 py-5 lg:flex"
      >
        {hideHomeLink ? (
          <div className="account-sidebar-brand flex min-h-11 items-center gap-3 rounded-lg px-2">
            <Image
              src="/ctnp-logo.png"
              alt="CTNP logo"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-full object-cover object-center"
            />
            <span className="account-sidebar-label text-sm font-semibold">Operation System</span>
          </div>
        ) : (
          <Link
            href="/dashboard"
            aria-label="Operations dashboard home"
            className="account-sidebar-brand flex min-h-11 items-center gap-3 rounded-lg px-2"
          >
            <Image
              src="/ctnp-logo.png"
              alt="CTNP logo"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-full object-cover object-center"
            />
            <span className="account-sidebar-label text-sm font-semibold">Operation System</span>
          </Link>
        )}
        {!hideHomeLink && (
          <Link
            href="/dashboard"
            aria-label="Operation System home"
            title="Operation System home"
            className={`account-sidebar-main-link mt-5 flex items-center gap-2 px-2 text-[11px] font-semibold ${darkMode ? "text-[var(--color-muted-dark)]" : "text-[var(--color-muted-dim-4)]"}`}
          >
            <ArrowLeft size={16} /> <span className="account-sidebar-label">Operation System home</span>
          </Link>
        )}
        <nav aria-label="Operations and attrition navigation" className={`${hideHomeLink ? "mt-[60px]" : "mt-6"} space-y-1 text-sm font-medium`}>
          {/* Exact route matches avoid marking a parent item active on nested pages. */}
          <Link
            href={overviewPath}
            prefetch={false}
            aria-label="Core Staffing"
            aria-current={isOverviewActive ? "page" : undefined}
            title="Core Staffing"
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 ${
              isOverviewActive
                ? "bg-white/20 text-white"
                : darkMode
                  ? "text-[var(--color-ink-dark-2)] hover:bg-white/5"
                  : "hover:bg-[var(--color-table-head-light)]"
            }`}
          >
            <Home size={18} /> <span className="account-sidebar-label">Core Staffing</span>
          </Link>
          <Link
            href={separationPath}
            prefetch={false}
            aria-label="Separation Analysis"
            aria-current={isSeparationActive ? "page" : undefined}
            title="Separation Analysis"
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 ${
              isSeparationActive
                ? "bg-white/20 text-white"
                : darkMode
                  ? "text-[var(--color-ink-dark-2)] hover:bg-white/5"
                  : "hover:bg-[var(--color-table-head-light)]"
            }`}
          >
            <BarChart3 size={18} /> <span className="account-sidebar-label">Separation Analysis</span>
          </Link>
          <Link
            href={trafficLightsPath}
            prefetch={false}
            aria-label="Traffic Lights"
            aria-current={isTrafficLightsActive ? "page" : undefined}
            title="Traffic Lights"
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 ${
              isTrafficLightsActive
                ? "bg-white/20 text-white"
                : darkMode
                  ? "text-[var(--color-ink-dark-2)] hover:bg-white/5"
                  : "hover:bg-[var(--color-table-head-light)]"
            }`}
          >
            <TrafficLightIcon size={18} /> <span className="account-sidebar-label">Traffic Lights</span>
          </Link>
          <Link
            href={rosterPath}
            prefetch={false}
            aria-label="Promotion & Offboarding"
            aria-current={isRosterActive ? "page" : undefined}
            title="Promotion & Offboarding"
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 ${
              isRosterActive
                ? "bg-white/20 text-white"
                : darkMode
                  ? "text-[var(--color-ink-dark-2)] hover:bg-white/5"
                  : "hover:bg-[var(--color-table-head-light)]"
            }`}
          >
            <UsersRound size={18} />
            <span className="account-sidebar-label">Promotion &amp; Offboarding</span>
          </Link>
          <Link
            href={settingsPath}
            prefetch={false}
            aria-label="Settings"
            aria-current={isSettingsActive ? "page" : undefined}
            title="Settings"
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 ${isSettingsActive ? "bg-white/20 text-white" : darkMode ? "text-[var(--color-ink-dark-2)] hover:bg-white/10" : "text-white/90 hover:bg-white/10"}`}
          >
            <Settings size={18} /> <span className="account-sidebar-label">Settings</span>
          </Link>
        </nav>
        <div className="account-sidebar-profile mt-auto flex min-h-14 shrink-0 items-center gap-2 rounded-lg px-2 py-2">
          <UserAvatar avatarUrl={avatarUrl} initials={initials} />
          <div className="account-sidebar-label min-w-0 flex-1">
            <p className="truncate text-xs font-semibold leading-4">{displayName}</p>
            <p className="truncate text-[10px] leading-4 text-white/75">{roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <LogOut aria-hidden="true" size={17} />
          </button>
        </div>
      </aside>

      {/* Mobile navigation reuses the same destinations and active-route state as desktop. */}
      <nav
        aria-label="Account navigation"
        className="account-mobile-nav fixed right-3 bottom-3 left-3 z-50 grid grid-cols-5 gap-1 rounded-xl border px-2 py-2 shadow-[0_8px_24px_var(--color-mobile-nav-shadow)] lg:hidden"
      >
        <Link
          href={overviewPath}
          prefetch={false}
          aria-current={isOverviewActive ? "page" : undefined}
          className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[9px] font-medium ${
            isOverviewActive
              ? "bg-white/20 text-white"
              : "hover:bg-white/20"
          }`}
        >
          <Home size={19} />
          <span>Overview</span>
        </Link>
        <Link
          href={separationPath}
          prefetch={false}
          aria-current={isSeparationActive ? "page" : undefined}
          className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[9px] font-medium ${
            isSeparationActive
              ? "bg-white/20 text-white"
              : "hover:bg-white/20"
          }`}
        >
          <BarChart3 size={19} />
          <span>Analysis</span>
        </Link>
        <Link
          href={trafficLightsPath}
          prefetch={false}
          aria-current={isTrafficLightsActive ? "page" : undefined}
          className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[9px] font-medium ${
            isTrafficLightsActive ? "bg-white/20 text-white" : "hover:bg-white/20"
          }`}
        >
          <TrafficLightIcon size={19} />
          <span>Traffic</span>
        </Link>
        <Link
          href={rosterPath}
          prefetch={false}
          aria-current={isRosterActive ? "page" : undefined}
          className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[9px] font-medium ${
            isRosterActive
              ? "bg-white/20 text-white"
              : "hover:bg-white/20"
          }`}
        >
          <UsersRound size={19} />
          <span className="text-center leading-tight">Promotion &amp; Offboarding</span>
        </Link>
        <Link
          href={settingsPath}
          prefetch={false}
          aria-current={isSettingsActive ? "page" : undefined}
          className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[9px] font-medium ${isSettingsActive ? "bg-white/20 text-white" : "hover:bg-white/20"}`}
        >
          <Settings size={18} />
          <span>Settings</span>
        </Link>
      </nav>
    </>
  );
}
