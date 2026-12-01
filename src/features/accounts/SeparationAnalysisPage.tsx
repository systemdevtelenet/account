"use client";

import { usePathname } from "next/navigation";
import AccountSidebar from "../../components/AccountSidebar";
import AccountHeader from "./AccountHeader";
import AttritionSummary from "../dashboard/AttritionSummary";
import useAccountSidebar from "./useAccountSidebar";
import useDashboardTheme from "../dashboard/useDashboardTheme";
import useLiveWorkforceResource from "../workforce/useLiveWorkforceResource";
import type { AccountWorkforceOverview } from "../../lib/supabase/workforce-data";

export default function SeparationAnalysisPage() {
  const pathname = usePathname();
  const routeSegments = pathname.split("/").filter(Boolean);
  const accountCode = routeSegments[1] === "accounts" ? routeSegments[2] : routeSegments[1];
  const { data, loading, error } = useLiveWorkforceResource<AccountWorkforceOverview>(
    `/api/accounts/${encodeURIComponent(accountCode ?? "")}/overview?period=Year`,
  );
  const darkMode = useDashboardTheme();
  const sidebar = useAccountSidebar();

  return (
    <main
      data-account-theme={darkMode ? "dark" : "light"}
      data-sidebar-collapsed={sidebar.collapsed}
      data-sidebar-open={sidebar.mobileOpen}
      className={`account-screen min-h-screen ${darkMode ? "bg-[var(--color-night)]" : "bg-[var(--color-paper)]"}`}
    >
      <AccountSidebar
        darkMode={darkMode}
        collapsed={sidebar.collapsed}
        mobileOpen={sidebar.mobileOpen}
        onClose={sidebar.closeMobile}
      />
      <div className="lg:pl-[220px]">
        <section className={`account-hero relative border-b px-4 pt-4 pb-8 sm:px-7 sm:pt-5 sm:pb-9 ${darkMode ? "border-[var(--color-rule-accent)] bg-[var(--color-hero-start)] text-[var(--color-ink-dark)]" : "border-[var(--color-rule-soft-2)] bg-white text-[var(--color-hero-deep)]"}`}>
          <div className="relative z-10">
            <AccountHeader initialDarkMode={darkMode} onMenuClick={sidebar.toggle} menuExpanded={sidebar.expanded} />
            <div className="account-page-heading mt-1 flex min-h-[92px] flex-wrap items-center justify-between gap-3 sm:min-h-[108px]">
              <div>
                <h1 className="text-[29px] font-bold leading-tight sm:text-[34px]">{data?.accountName ?? "Separation analysis"}</h1>
                <p className={`mt-2 max-w-[60ch] text-sm leading-6 ${darkMode ? "text-[var(--color-muted-dark-3)]" : "text-[var(--color-muted-dim-3)]"}`}>
                  Recorded exits and separation reasons for this account.
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="account-content flex flex-col space-y-5 px-4 py-5 pb-24 sm:px-7 lg:pb-8" aria-busy={loading}>
          {error && !data && <p role="alert" className="rounded-lg border border-red-300 bg-white px-4 py-3 text-sm text-red-700">Workforce records could not be loaded. {error}</p>}
          <AttritionSummary data={data} loading={loading} showDriverCards />
        </div>
      </div>
    </main>
  );
}
