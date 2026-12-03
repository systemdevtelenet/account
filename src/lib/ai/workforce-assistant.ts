import "server-only";

import type { AccessResult } from "../auth/access";
import { isTeamLeadForAccount } from "../auth/access";
import { getAccountWorkforce, getDashboardWorkforce } from "../supabase/workforce-data";

type AllowedActor = Extract<AccessResult, { status: "allowed" }>["actor"];

/** Loads only the signed-in actor's existing, aggregated dashboard data for the model. */
export async function getWorkforceAssistantContext(actor: AllowedActor, accountCode?: string) {
  const scope = actor.role === "team-lead" ? actor.workforceScope : undefined;
  const reportingYear = Number(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
  }).format(new Date()));

  if (accountCode) {
    if (!isTeamLeadForAccount(actor, accountCode)) return null;
    const data = await getAccountWorkforce(accountCode, "Year", undefined, scope);
    if (!data) return null;

    return {
      scope: "account" as const,
      reportingYear,
      role: actor.role,
      account: {
        accountName: data.accountName,
        totalEmployees: data.totalEmployees,
        activeEmployees: data.activeEmployees,
        employeesOnLeave: data.employeesOnLeave,
        recordedResignations: data.recordedResignations,
        annualExitCount: data.annualExitCount,
        quarterlyExits: data.quarterlyExits,
        annualSeparationReasons: data.annualSeparationReasons.slice(0, 10),
      },
    };
  }

  const data = await getDashboardWorkforce("Year", undefined, scope);

  return {
    scope: "dashboard" as const,
    reportingYear,
    role: actor.role,
    workforce: {
      totalEmployees: data.totalEmployees,
      activeEmployees: data.activeEmployees,
      employeesOnLeave: data.employeesOnLeave,
      recordedResignations: data.recordedResignations,
      offboardingHistoryAvailable: data.offboardingHistoryAvailable,
      annualExitCount: data.annualExitCount,
      annualSeparationReasons: data.annualSeparationReasons.slice(0, 10),
      quarterlyExits: data.quarterlyExits,
      annualExitScopeCounts: data.annualExitScopeCounts,
      annualCompanyExitsByAccount: data.annualCompanyExitsByAccount.slice(0, 30),
      accounts: data.accounts.map(({ accountCode, fullTitle, totalEmployees, activeEmployees, employeesOnLeave }) => ({
        accountCode,
        accountName: fullTitle,
        totalEmployees,
        activeEmployees,
        employeesOnLeave,
      })),
    },
  };
}
