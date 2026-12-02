import "server-only";

import type { AccessResult } from "../auth/access";
import { getDashboardWorkforce } from "../supabase/workforce-data";

type AllowedActor = Extract<AccessResult, { status: "allowed" }>["actor"];

/** Loads only the signed-in actor's existing, aggregated dashboard data for the model. */
export async function getWorkforceAssistantContext(actor: AllowedActor) {
  const scope = actor.role === "team-lead" ? actor.workforceScope : undefined;
  const data = await getDashboardWorkforce("Year", undefined, scope);

  return {
    reportingYear: new Date().getFullYear(),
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
