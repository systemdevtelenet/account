import "server-only";

import type { AccessResult } from "../auth/access";
import { isTeamLeadForAccount } from "../auth/access";
import { getDashboardTrafficLightsOverview } from "../supabase/traffic-light-analytics";
import { getAccountWorkforce, getDashboardWorkforce } from "../supabase/workforce-data";
import type { TrafficLightsOverview } from "../traffic-lights-types";

type AllowedActor = Extract<AccessResult, { status: "allowed" }>["actor"];

type AssistantTrafficLights = {
  available: true;
  currentFriday: string;
  totals: TrafficLightsOverview["totals"];
  accounts: Array<Pick<TrafficLightsOverview["accounts"][number], "accountCode" | "accountName" | "assignedEmployees" | "checkedIn" | "statusCounts">>;
  weeklyTrend: TrafficLightsOverview["weeklyTrend"];
} | { available: false };

/** Reduces Traffic Lights aggregates to count-only assistant context. */
async function loadTrafficLightsContext(actor: AllowedActor, accountCode?: string): Promise<AssistantTrafficLights> {
  try {
    const scope = actor.role === "team-lead" ? actor.workforceScope : undefined;
    const data = await getDashboardTrafficLightsOverview(scope, accountCode);
    return {
      available: true,
      currentFriday: data.currentFriday,
      totals: data.totals,
      accounts: data.accounts.map(({ accountCode: code, accountName, assignedEmployees, checkedIn, statusCounts }) => ({
        accountCode: code,
        accountName,
        assignedEmployees,
        checkedIn,
        statusCounts,
      })),
      weeklyTrend: data.weeklyTrend,
    };
  } catch (error) {
    console.error("[workforce-assistant] Could not load Traffic Lights aggregates", {
      message: error instanceof Error ? error.message : String(error),
    });
    return { available: false };
  }
}

/** Loads only the signed-in actor's existing, aggregated dashboard data for the model. */
export async function getWorkforceAssistantContext(
  actor: AllowedActor,
  accountCode?: string,
  options: { includeTrafficLights?: boolean } = {},
) {
  const scope = actor.role === "team-lead" ? actor.workforceScope : undefined;
  const reportingYear = Number(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
  }).format(new Date()));

  if (accountCode) {
    if (!isTeamLeadForAccount(actor, accountCode)) return null;
    const [data, trafficLights] = await Promise.all([
      getAccountWorkforce(accountCode, "Year", undefined, scope),
      options.includeTrafficLights ? loadTrafficLightsContext(actor, accountCode) : Promise.resolve(undefined),
    ]);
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
      ...(trafficLights ? { trafficLights } : {}),
    };
  }

  const [data, trafficLights] = await Promise.all([
    getDashboardWorkforce("Year", undefined, scope),
    options.includeTrafficLights ? loadTrafficLightsContext(actor) : Promise.resolve(undefined),
  ]);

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
    ...(trafficLights ? { trafficLights } : {}),
  };
}
