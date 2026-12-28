"use client";

import type { DashboardWorkforceSummary } from "../../lib/supabase/workforce-data";
import useLiveWorkforceResource from "../workforce/useLiveWorkforceResource";

const VISIBLE_ACCOUNT_CODES = ["BF", "COVA", "DFT", "FLEET", "FLEXAR", "JS", "RM"];

export type AccountCard = {
  shortTitle: string;
  fullTitle: string;
  route: string;
  totalEmployees: number;
  activeEmployees: number;
};

type DashboardWorkforceData = DashboardWorkforceSummary & {
  accounts: Array<{
    accountCode: string;
    fullTitle: string;
    route: string;
    totalEmployees: number;
    activeEmployees: number;
  }>;
};

type DashboardAccounts = {
  accountSwitcherAccounts: AccountCard[];
  summary: DashboardWorkforceSummary | null;
  loading: boolean;
  error: string;
};

/** Loads authorized dashboard totals and account cards for the current chart period and anchor. */
export default function useDashboardAccounts(period: string, anchor: string): DashboardAccounts {
  const { data, loading, error } = useLiveWorkforceResource<DashboardWorkforceData>(
    `/api/dashboard/workforce?period=${encodeURIComponent(period)}&anchor=${encodeURIComponent(anchor)}`,
  );
  const accountSwitcherAccounts = (data?.accounts ?? [])
    .map((account): AccountCard => {
      const code = account.accountCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
      return {
        shortTitle: code === "FLEX" ? "FLEXAR" : code,
        fullTitle: account.fullTitle,
        route: account.route,
        totalEmployees: account.totalEmployees,
        activeEmployees: account.activeEmployees,
      };
    })
    .filter((account) => VISIBLE_ACCOUNT_CODES.includes(account.shortTitle))
    .sort((first, second) =>
      VISIBLE_ACCOUNT_CODES.indexOf(first.shortTitle) - VISIBLE_ACCOUNT_CODES.indexOf(second.shortTitle));

  return {
    accountSwitcherAccounts,
    summary: data ? {
      totalEmployees: data.totalEmployees,
      activeEmployees: data.activeEmployees,
      employeesOnLeave: data.employeesOnLeave,
      recordedResignations: data.recordedResignations,
      yearToDateHires: data.yearToDateHires,
      offboardingHistoryAvailable: data.offboardingHistoryAvailable,
      annualExitCount: data.annualExitCount,
      chart: data.chart,
      movements: data.movements,
      quarterlyExits: data.quarterlyExits,
      annualSeparationReasons: data.annualSeparationReasons,
      annualExitScopeCounts: data.annualExitScopeCounts,
      annualCompanyExitsByAccount: data.annualCompanyExitsByAccount,
      annualAccountMovementCount: data.annualAccountMovementCount,
      annualAccountMovementReasons: data.annualAccountMovementReasons,
    } : null,
    loading,
    error,
  };
}
