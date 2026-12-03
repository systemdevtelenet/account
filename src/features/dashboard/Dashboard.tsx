"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Header from "../../components/Header";
import WorkforceOverview, { type OverviewPeriod } from "./WorkforceOverview";
import AttritionSummary from "./AttritionSummary";
import AccountSwitcher from "./AccountSwitcher";
import WorkforceAssistant from "./WorkforceAssistant";
import useDashboardAccounts, { type AccountCard } from "./useDashboardAccounts";
import useLiveWorkforceResource from "../workforce/useLiveWorkforceResource";
import type { TrafficLightsOverview as TrafficLightsData } from "../../lib/traffic-lights-types";
import useDashboardTheme from "./useDashboardTheme";
import {
  getAccountSearchSnapshot,
  getServerAccountSearchSnapshot,
  subscribeToAccountSearch,
} from "../../lib/account-search";
import { getCurrentWorkforceAnchor, shiftWorkforceAnchor } from "../../lib/workforce-chart-range";

type DashboardProps = {
  initialDarkMode?: boolean;
  assistantStorageScope: string;
};

/** Composes the main workforce dashboard, account picker, and user-scoped assistant. */
export default function Dashboard({ initialDarkMode = false, assistantStorageScope }: DashboardProps) {
  const router = useRouter();
  // The server uses the cookie snapshot; the client follows local storage and theme events.
  const darkMode = useDashboardTheme(initialDarkMode);
  const accountSearch = useSyncExternalStore(
    subscribeToAccountSearch,
    getAccountSearchSnapshot,
    getServerAccountSearchSnapshot,
  );
  const [overviewPeriod, setOverviewPeriod] = useState<OverviewPeriod>("Year");
  const [overviewAnchor, setOverviewAnchor] = useState(() => getCurrentWorkforceAnchor("Year"));
  const {
    accountSwitcherAccounts,
    summary,
    loading,
    error,
  } = useDashboardAccounts(overviewPeriod, overviewAnchor);
  const { data: trafficLights, loading: trafficLightsLoading, error: trafficLightsError } =
    useLiveWorkforceResource<TrafficLightsData>("/api/dashboard/traffic-lights");
  const [transitionOpen, setTransitionOpen] = useState(false);
  const [dropExpanded, setDropExpanded] = useState(false);
  const [dropOrigin, setDropOrigin] = useState({ x: 0, y: 0 });
  const [transitionAccount, setTransitionAccount] =
    useState<AccountCard | null>(null);

  /** Starts the account-card transition, then navigates after its full-screen animation. */
  const openAccount = (
    account: AccountCard,
    source: HTMLElement,
  ) => {
    if (transitionOpen) {
      return;
    }

    // Start the transition at the selected card so the route change follows its animation.
    const cardBounds = source.getBoundingClientRect();
    const origin = {
      x: cardBounds.left + cardBounds.width / 2,
      y: cardBounds.top + cardBounds.height / 2,
    };

    setDropOrigin(origin);
    setTransitionAccount(account);
    setTransitionOpen(true);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => setDropExpanded(true));
    });

    // Let the expansion finish before changing to the account route.
    window.setTimeout(() => {
      router.push(account.route);
    }, 1100);
  };

  return (
    <main className="dashboard-home min-h-screen">
      {/* Hide the header beneath the full-screen route transition. */}
      {!transitionOpen && <Header initialDarkMode={initialDarkMode} />}

      <section className="dashboard-intro px-4 pt-28 pb-6 sm:px-6 sm:pt-32 sm:pb-8 xl:px-8">
        <div className="dashboard-container dashboard-heading">
          <div>
            <h1 className="text-[30px] leading-tight font-bold sm:text-[38px]">
              Dashboard
            </h1>
          </div>
        </div>
      </section>

      <section
        className="dashboard-analytics px-4 pb-8 sm:px-6 sm:pb-10 xl:px-8"
      >
        <div className="dashboard-container">
          <WorkforceOverview
            darkMode={darkMode}
            period={overviewPeriod}
            onPeriodChange={(period) => {
              setOverviewPeriod(period);
              setOverviewAnchor(getCurrentWorkforceAnchor(period));
            }}
            anchorDate={overviewAnchor}
            onNavigate={(amount) => setOverviewAnchor((anchor) => shiftWorkforceAnchor(overviewPeriod, anchor, amount))}
            data={summary}
            loading={loading}
            error={error}
            trafficData={trafficLights}
            trafficLoading={trafficLightsLoading}
            trafficError={trafficLightsError}
          />
          <AttritionSummary data={summary} loading={loading} />
        </div>
      </section>

      <WorkforceAssistant key={assistantStorageScope} storageScope={assistantStorageScope} />

      <AccountSwitcher
        accounts={accountSwitcherAccounts}
        loading={loading}
        error={error}
        searchTerm={accountSearch}
        onOpen={openAccount}
      />

      {transitionOpen && (
        <div
          className="fixed inset-0 z-[200] overflow-hidden"
          role="status"
          aria-live="polite"
          aria-label={`Opening ${transitionAccount?.fullTitle ?? "account"}`}
        >
          <div
            className={`absolute h-[12vmax] w-[12vmax] -translate-x-1/2 -translate-y-1/2 rounded-[52%_48%_44%_56%] transition-transform duration-1000 ease-[cubic-bezier(0.65,0,0.35,1)] will-change-transform ${darkMode ? "bg-[var(--color-night)]" : "bg-white"
              } ${dropExpanded ? "scale-[24]" : "scale-0"}`}
            style={{
              left: dropOrigin.x,
              top: dropOrigin.y,
            }}
          />
          <div
            className={`absolute inset-0 z-10 flex flex-col items-center justify-center transition-[opacity,transform] delay-500 duration-300 ${darkMode ? "text-white" : "text-[var(--color-ink-deep)]"
              } ${dropExpanded
                ? "translate-y-0 opacity-100"
                : "translate-y-3 opacity-0"
              }`}
          >
            <span className="text-4xl font-black tracking-[0.2em]">
              {transitionAccount?.shortTitle}
            </span>
            <span
              className={`mt-3 text-xs font-medium ${darkMode ? "text-white/70" : "text-[var(--color-muted)]"
                }`}
            >
              Opening {transitionAccount?.fullTitle}
            </span>
          </div>
        </div>
      )}
    </main>
  );
}
