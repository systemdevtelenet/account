import "server-only";

import { unstable_cache } from "next/cache";
import { createSupabaseAdminClient } from "./admin";
import { WORKFORCE_DATA_CACHE_TAG, WORKFORCE_DATA_REVALIDATE_SECONDS } from "./workforce-cache";
import { getAccountRoutes } from "../workforce-routes";
import { normalizeWorkforceAnchor, parseWorkforceAnchor, type WorkforcePeriod } from "../workforce-chart-range";
import type { WorkforceScope } from "../workforce-scope";

export type { WorkforcePeriod } from "../workforce-chart-range";

export type WorkforceChartPoint = {
  date: string;
  hires: number;
  offboardings: number;
};

export type WorkforceMovement = { label: string; count: number };

export type WorkforceSummary = {
  totalEmployees: number;
  activeEmployees: number;
  employeesOnLeave: number;
  recordedResignations: number;
  yearToDateHires: number;
  offboardingHistoryAvailable: boolean;
  chart: WorkforceChartPoint[];
  movements: WorkforceMovement[];
};

export type SeparationAnalysisSummary = {
  annualExitCount: number | null;
  quarterlyExits: Array<{ quarter: number; count: number | null; change: number | null; topReason: string | null }>;
  annualSeparationReasons: Array<{ label: string; count: number }>;
};

export type DashboardAttritionBreakdown = {
  annualExitScopeCounts: { company: number; account: number; lob: number; internal: number; unclassified: number };
  annualCompanyExitsByAccount: Array<{ accountId: number | null; accountName: string; count: number }>;
  annualAccountMovementCount: number;
  annualAccountMovementReasons: Array<{ label: string; count: number }>;
};

export type DashboardWorkforceSummary = WorkforceSummary & SeparationAnalysisSummary & DashboardAttritionBreakdown;

export type WorkforceAccount = {
  accountId: number;
  accountCode: string;
  fullTitle: string;
  route: string;
  totalEmployees: number;
  activeEmployees: number;
  employeesOnLeave: number;
};

export type WorkforceEmployee = {
  id: number;
  employeeCode: string;
  employeeName: string;
  position: string;
  status: string;
};

export type AccountWorkforceOverview = WorkforceSummary & SeparationAnalysisSummary & {
  accountName: string;
  employees: WorkforceEmployee[];
};

type AccountRow = {
  account_id: number;
  account_code: string;
  account_name: string | null;
  is_active: boolean;
};

type EmployeeRow = {
  id: number;
  employee_code: string | null;
  employee_name: string | null;
  hire_date: string | null;
  status_id: number | null;
  position_id: number | null;
};

type AssignmentRow = {
  employee_id: number;
  account_id: number | null;
  effective_from: string | null;
  effective_to: string | null;
};

type SeparationRow = {
  employee_id: number | null;
  reason: string | null;
  from_account_id: number | null;
  to_account_id: number | null;
  separation_date: string | null;
  exit_scope: "company" | "account" | "lob" | "none" | "unknown";
};

/** Determines whether an offboarding event contributes to company-level or account-level exit totals. */
function isCountedExit(event: SeparationRow, accountId: number | null) {
  if (accountId === null) return event.exit_scope === "company";
  return event.from_account_id === accountId &&
    (event.exit_scope === "company" || event.exit_scope === "account" || event.exit_scope === "lob");
}

/** Converts an optional database separation reason into a stable human-readable label. */
function reasonLabel(reason: string | null) {
  return (reason?.trim() || "Unspecified").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Aggregates recorded exits by reason and quarter through the current reporting date. */
function getSeparationAnalysis(
  yearSeparations: SeparationRow[],
  reportingDate: Date,
  historyAvailable: boolean,
): SeparationAnalysisSummary {
  const reasonCounts = yearSeparations.reduce((counts, event) => {
    const label = reasonLabel(event.reason);
    counts.set(label, (counts.get(label) ?? 0) + 1);
    return counts;
  }, new Map<string, number>([
    ["Resigned", 0],
    ["Awol", 0],
    ["Terminated", 0],
    ["Account Removed", 0],
    ["Reprofiled", 0],
  ]));
  const annualSeparationReasons = [...reasonCounts]
    .map(([label, count]) => ({ label, count }))
    .sort((left, right) => right.count - left.count);

  const year = reportingDate.getUTCFullYear();
  const quarterCounts = Array.from({ length: 4 }, (_, index) => {
    const quarter = index + 1;
    const start = new Date(Date.UTC(year, index * 3, 1));
    const end = new Date(Date.UTC(year, (index + 1) * 3, 1));
    let count = 0;
    const reasons = new Map<string, number>();
    for (const event of yearSeparations) {
      if (!event.separation_date) continue;
      const date = new Date(`${event.separation_date.slice(0, 10)}T00:00:00Z`);
      if (date < start || date >= end || date > reportingDate) continue;
      count += 1;
      const label = reasonLabel(event.reason);
      reasons.set(label, (reasons.get(label) ?? 0) + 1);
    }
    return {
      quarter,
      count: historyAvailable ? count : null,
      topReason: [...reasons].sort((left, right) => right[1] - left[1])[0]?.[0] ?? null,
    };
  });

  const quarterlyExits = quarterCounts.map((item, index) => ({
    ...item,
    change: index > 0 && item.count !== null && quarterCounts[index - 1].count !== null
      ? item.count - quarterCounts[index - 1].count!
      : null,
  }));

  return {
    annualExitCount: historyAvailable ? yearSeparations.length : null,
    quarterlyExits,
    annualSeparationReasons,
  };
}

type SelectPage<T> = (
  from: number,
  to: number,
) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null; count?: number | null }>;

const PAGE_SIZE = 1_000;

/** Normalizes account and status strings before workforce data comparisons. */
function normalize(value: string) {
  const normalized = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return normalized === "FLEX" ? "FLEXAR" : normalized;
}

/** Creates date bins for the selected chart period, anchor, and reporting date. */
function periodBins(period: WorkforcePeriod, now: Date, requestedAnchor?: string | null) {
  const today = now.toISOString().slice(0, 10);
  const anchorValue = requestedAnchor && parseWorkforceAnchor(requestedAnchor)
    ? normalizeWorkforceAnchor(period, requestedAnchor)
    : normalizeWorkforceAnchor(period, today);
  const anchor = parseWorkforceAnchor(anchorValue)!;
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();
  let start: Date;
  let count: number;
  let unit: "day" | "month";

  if (period === "Week") {
    start = anchor;
    const currentWeekStart = parseWorkforceAnchor(normalizeWorkforceAnchor("Week", today))!;
    count = start > currentWeekStart ? 0 : start.getTime() === currentWeekStart.getTime()
      ? Math.floor((now.getTime() - start.getTime()) / 86_400_000) + 1
      : 7;
    unit = "day";
  } else if (period === "Month") {
    start = anchor;
    count = year > currentYear || (year === currentYear && month > currentMonth)
      ? 0
      : year === currentYear && month === currentMonth
        ? now.getUTCDate()
        : new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    unit = "day";
  } else if (period === "Quarter") {
    start = anchor;
    const quarterEndMonth = month + 2;
    count = year > currentYear || (year === currentYear && month > Math.floor(currentMonth / 3) * 3)
      ? 0
      : year === currentYear && quarterEndMonth >= currentMonth
        ? currentMonth - month + 1
        : 3;
    unit = "month";
  } else {
    start = anchor;
    count = year > currentYear ? 0 : year === currentYear ? currentMonth + 1 : 12;
    unit = "month";
  }

  const bins = Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    if (unit === "day") date.setUTCDate(date.getUTCDate() + index);
    if (unit === "month") date.setUTCMonth(date.getUTCMonth() + index);
    return date;
  });
  const end = bins.length ? new Date(bins[bins.length - 1]) : new Date(start);
  if (bins.length && unit === "day") end.setUTCDate(end.getUTCDate() + 1);
  if (bins.length && unit === "month") end.setUTCMonth(end.getUTCMonth() + 1);

  return { bins, start, end, unit };
}

/** Finds the chart bin containing a date while excluding dates outside the reporting window. */
function dateBinIndex(dateString: string | null, start: Date, end: Date, unit: "day" | "month", through: Date) {
  if (!dateString) return -1;
  const date = new Date(`${dateString.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date < start || date >= end || date > through) return -1;

  if (unit === "day") return Math.floor((date.getTime() - start.getTime()) / 86_400_000);
  return (date.getUTCFullYear() - start.getUTCFullYear()) * 12 + date.getUTCMonth() - start.getUTCMonth();
}

/** Formats a chart bin label using the selected reporting period. */
function formatBinLabel(date: Date, period: WorkforcePeriod) {
  if (period === "Week") return date.toLocaleDateString("en", { weekday: "short", timeZone: "UTC" });
  if (period === "Month") return String(date.getUTCDate());
  return date.toLocaleDateString("en", { month: "short", timeZone: "UTC" });
}

/** Returns the company reporting date in the Asia/Manila timezone. */
function getReportingDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  /** Reads one date component from the Manila-local reporting date. */
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value);
  return new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
}

/** Classifies source status labels as active workforce members. */
function isActiveStatus(status: string | undefined) {
  return status === "Active" || status === "Lateral";
}

/** Classifies source status labels as employees currently on leave. */
function isOnLeaveStatus(status: string | undefined) {
  return status === "On Leave";
}

/** Returns the display label for a known employee status or a safe fallback. */
function statusLabel(status: string | undefined) {
  return status || "Unknown";
}

/** Fetches every row through bounded pages so summaries are not silently truncated by the database page limit. */
async function readAllRows<T>(selectPage: SelectPage<T>) {
  const rows: T[] = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error, count } = await selectPage(offset, offset + PAGE_SIZE - 1);
    if (error) throw Object.assign(new Error(`Supabase could not load workforce rows: ${error.message}`), { code: error.code });
    const page = data ?? [];
    rows.push(...page);
    if (count != null ? offset + page.length >= count : page.length < PAGE_SIZE) return rows;
  }
}

/** Checks whether an account assignment is effective now and has not ended. */
function isCurrentAssignment(assignment: AssignmentRow, now: Date) {
  if (assignment.effective_to !== null) return false;
  if (!assignment.effective_from) return true;

  const effectiveFrom = Date.parse(assignment.effective_from);
  return !Number.isNaN(effectiveFrom) && effectiveFrom <= now.getTime();
}

/** Calculates workforce totals, movement counts, and chart points for the selected account and period. */
function getSummary(
  employees: EmployeeRow[],
  assignments: AssignmentRow[],
  separations: SeparationRow[],
  statusNames: Map<number, string>,
  accountId: number | null,
  period: WorkforcePeriod,
  now: Date,
  historicalAssignments = assignments,
  chartAnchor?: string | null,
  offboardingHistoryAvailable = true,
): WorkforceSummary {
  const accountAssignments = accountId === null
    ? assignments
    : assignments.filter((assignment) => assignment.account_id === accountId);
  const assignedEmployeeIds = new Set(accountAssignments.map(({ employee_id }) => employee_id));
  const assignedEmployees = employees.filter(({ id }) => assignedEmployeeIds.has(id));
  const statuses = assignedEmployees.map(({ status_id }) => status_id ? statusNames.get(status_id) : undefined);
  const accountSeparations = separations.filter((event) => isCountedExit(event, accountId));
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const yearEnd = new Date(Date.UTC(now.getUTCFullYear() + 1, 0, 1));
  const recordedResignations = accountSeparations.filter((event) => {
    const eventDate = event.separation_date ? new Date(`${event.separation_date.slice(0, 10)}T00:00:00Z`) : null;
    return eventDate !== null && eventDate >= yearStart && eventDate < yearEnd && eventDate <= now;
  }).length;
  const { bins, start, end, unit } = periodBins(period, now, chartAnchor);
  const accountHireAssignments = accountId === null
    ? historicalAssignments
    : historicalAssignments.filter((assignment) => assignment.account_id === accountId);
  const yearStartDate = `${now.getUTCFullYear()}-01-01`;
  const reportingDay = now.toISOString().slice(0, 10);
  const yearToDateHireIds = new Set<number>();
  const yearToDateHireCandidates = new Set<number>();
  const employeesById = new Map(employees.map((employee) => [employee.id, employee]));
  if (accountId !== null) {
    for (const assignment of accountHireAssignments) {
      if (assignment.account_id !== accountId) continue;
      const employee = employeesById.get(assignment.employee_id);
      if (!employee) continue;
      const hireDate = employee.hire_date?.slice(0, 10);
      if (!hireDate || hireDate < yearStartDate || hireDate > reportingDay) continue;
      if ((!assignment.effective_from || hireDate >= assignment.effective_from.slice(0, 10)) &&
          (!assignment.effective_to || hireDate <= assignment.effective_to.slice(0, 10))) {
        yearToDateHireCandidates.add(employee.id);
      }
    }
  }
  for (const employee of employees) {
    const hireDate = employee.hire_date?.slice(0, 10);
    if (!hireDate || hireDate < yearStartDate || hireDate > reportingDay) continue;
    if (accountId === null || yearToDateHireCandidates.has(employee.id)) {
      yearToDateHireIds.add(employee.id);
    }
  }
  const hireCounts = bins.map(() => 0);
  const offboardingCounts = bins.map(() => 0);

  // A hire is attributed to an account only when its assignment covered the hire date.
  const hireEvents = new Set<string>();
  if (accountId === null) {
    // The main dashboard represents the complete employee database, independent of assignments.
    for (const employee of employees) {
      if (!employee.hire_date) continue;
      const index = dateBinIndex(employee.hire_date, start, end, unit, now);
      if (index >= 0) hireEvents.add(`${employee.id}:${index}`);
    }
  } else {
    for (const assignment of accountHireAssignments) {
      const employee = employeesById.get(assignment.employee_id);
      if (!employee?.hire_date) continue;
      const hiredAt = employee.hire_date.slice(0, 10);
      if (assignment.effective_from && hiredAt < assignment.effective_from.slice(0, 10)) continue;
      if (assignment.effective_to && hiredAt > assignment.effective_to.slice(0, 10)) continue;
      const index = dateBinIndex(hiredAt, start, end, unit, now);
      if (index >= 0) hireEvents.add(`${employee.id}:${index}`);
    }
  }
  for (const hire of hireEvents) hireCounts[Number(hire.slice(hire.lastIndexOf(":") + 1))] += 1;

  for (const event of accountSeparations) {
    const index = dateBinIndex(event.separation_date, start, end, unit, now);
    if (index >= 0) offboardingCounts[index] += 1;
  }

  const movementCounts = new Map<string, number>();
  for (const event of accountSeparations) {
    if (!event.separation_date || event.separation_date.slice(0, 4) !== String(now.getUTCFullYear()) || event.separation_date.slice(0, 10) > now.toISOString().slice(0, 10)) continue;
    const label = reasonLabel(event.reason);
    movementCounts.set(label, (movementCounts.get(label) ?? 0) + 1);
  }

  return {
    totalEmployees: assignedEmployees.length,
    activeEmployees: statuses.filter(isActiveStatus).length,
    employeesOnLeave: statuses.filter(isOnLeaveStatus).length,
    recordedResignations,
    yearToDateHires: yearToDateHireIds.size,
    offboardingHistoryAvailable,
    chart: bins.map((date, index) => ({
      date: formatBinLabel(date, period),
      hires: hireCounts[index],
      offboardings: offboardingCounts[index],
    })),
    movements: [...movementCounts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((left, right) => right.count - left.count),
  };
}

/** Restricts the requested chart period to the supported period values. */
export function parseWorkforcePeriod(value: string | null): WorkforcePeriod {
  return value === "Week" || value === "Month" || value === "Quarter" || value === "Year" ? value : "Year";
}

const getCachedWorkforceSourceRows = unstable_cache(
  async (databaseUrl: string) => {
    if (!databaseUrl || databaseUrl !== process.env.SUPABASE_URL) {
      throw new Error("The workforce cache database key does not match this deployment.");
    }
    const supabase = createSupabaseAdminClient();
    const [allAccounts, employees, assignments, separationHistory, statuses, positions] = await Promise.all([
      readAllRows<AccountRow>((from, to) => supabase
        .from("accounts")
        .select("account_id,account_code,account_name,is_active", { count: "exact" })
        .order("account_id")
        .range(from, to)),
      readAllRows<EmployeeRow>((from, to) => supabase
        .from("employees")
        .select("id,employee_code,employee_name,hire_date,status_id,position_id", { count: "exact" })
        .order("id")
        .range(from, to)),
      readAllRows<AssignmentRow>((from, to) => supabase
        .from("employee_assignments")
        .select("employee_id,account_id,effective_from,effective_to", { count: "exact" })
        .order("assignment_id")
        .range(from, to)),
      readAllRows<SeparationRow>((from, to) => supabase
        .from("operation_system_attrition_events")
        .select("id,employee_id,reason,separation_date,from_account_id,to_account_id,exit_scope", { count: "exact" })
        .order("id")
        .range(from, to)),
      readAllRows<{ status_id: number; status_name: string }>((from, to) => supabase
        .from("statuses")
        .select("status_id,status_name", { count: "exact" })
        .order("status_id")
        .range(from, to)),
      readAllRows<{ position_id: number; position_name: string }>((from, to) => supabase
        .from("positions")
        .select("position_id,position_name", { count: "exact" })
        .order("position_id")
        .range(from, to)),
    ]);

    return {
      accounts: allAccounts.filter((account) => account.is_active),
      allAccounts,
      employees,
      assignments,
      separations: separationHistory,
      offboardingHistoryAvailable: separationHistory.length > 0,
      statuses,
      positions,
    };
  },
  ["workforce-source-rows-v1"],
  { revalidate: WORKFORCE_DATA_REVALIDATE_SECONDS, tags: [WORKFORCE_DATA_CACHE_TAG] },
);

/** Loads the source tables required for workforce summaries through the shared cached reader. */
async function readWorkforceRows() {
  const rows = await getCachedWorkforceSourceRows(process.env.SUPABASE_URL ?? "missing-supabase-url");
  return {
    ...rows,
    accounts: rows.accounts.filter((account) => account.is_active),
    statusNames: new Map(rows.statuses.map((row) => [row.status_id, row.status_name])),
    positionNames: new Map(rows.positions.map((row) => [row.position_id, row.position_name])),
  };
}

/** Filters workforce rows to the team lead’s assigned employee and account allowlist. */
function applyWorkforceScope<T extends Awaited<ReturnType<typeof readWorkforceRows>>>(
  rows: T,
  scope?: WorkforceScope,
): T {
  if (!scope) return rows;

  const allowedAccounts = new Map(scope.accounts.map((account) => [normalize(account.accountCode), new Set(account.employeeIds)]));
  const accounts = rows.accounts.filter((account) => allowedAccounts.has(normalize(account.account_code)));
  const memberIdsByAccountId = new Map(accounts.map((account) => [
    account.account_id,
    allowedAccounts.get(normalize(account.account_code))!,
  ]));
  const allowedEmployeeIds = new Set([...memberIdsByAccountId.values()].flatMap((memberIds) => [...memberIds]));

  return {
    ...rows,
    accounts,
    allAccounts: rows.allAccounts.filter((account) => allowedAccounts.has(normalize(account.account_code))),
    employees: rows.employees.filter((employee) => allowedEmployeeIds.has(employee.id)),
    assignments: rows.assignments.filter((assignment) =>
      memberIdsByAccountId.get(assignment.account_id ?? -1)?.has(assignment.employee_id) ?? false,
    ),
    separations: rows.separations.filter((event) =>
      event.employee_id !== null && allowedEmployeeIds.has(event.employee_id),
    ),
  };
}

/** Builds the main dashboard summary and exit breakdown using only the optional authorized scope. */
export async function getDashboardWorkforce(period: WorkforcePeriod, chartAnchor?: string | null, scope?: WorkforceScope) {
  const rows = applyWorkforceScope(await readWorkforceRows(), scope);
  const now = new Date();
  const reportingDate = getReportingDate();
  const activeAccountIds = new Set(rows.accounts.map(({ account_id }) => account_id));
  const activeAccountAssignments = rows.assignments.filter((assignment) => activeAccountIds.has(assignment.account_id ?? -1));
  const currentAssignments = activeAccountAssignments.filter((assignment) => isCurrentAssignment(assignment, now));
  const summary = getSummary(rows.employees, currentAssignments, rows.separations, rows.statusNames, null, period, reportingDate, activeAccountAssignments, chartAnchor, rows.offboardingHistoryAvailable);
  const accounts: WorkforceAccount[] = rows.accounts.map((account) => {
    const assignedEmployeeIds = new Set(currentAssignments
      .filter((assignment) => assignment.account_id === account.account_id)
      .map(({ employee_id }) => employee_id));
    let totalEmployees = 0;
    let activeEmployees = 0;
    let employeesOnLeave = 0;
    for (const employee of rows.employees) {
      if (!assignedEmployeeIds.has(employee.id)) continue;
      totalEmployees += 1;
      const status = employee.status_id ? rows.statusNames.get(employee.status_id) : undefined;
      if (isActiveStatus(status)) activeEmployees += 1;
      if (isOnLeaveStatus(status)) employeesOnLeave += 1;
    }
    return {
      accountId: account.account_id,
      accountCode: account.account_code,
      fullTitle: account.account_name || account.account_code,
      route: getAccountRoutes(account.account_code).overview,
      totalEmployees,
      activeEmployees,
      employeesOnLeave,
    };
  }).filter((account) => account.totalEmployees > 0);

  const year = reportingDate.getUTCFullYear();
  const reportingDay = reportingDate.toISOString().slice(0, 10);
  const yearExitEvents = rows.separations.filter((event) =>
    event.separation_date?.slice(0, 4) === String(year) && event.separation_date.slice(0, 10) <= reportingDay,
  );
  const yearSeparations = yearExitEvents.filter((event) => isCountedExit(event, null));
  const annualExitScopeCounts = {
    company: yearExitEvents.filter((event) => event.exit_scope === "company").length,
    account: yearExitEvents.filter((event) => event.exit_scope === "account").length,
    lob: yearExitEvents.filter((event) => event.exit_scope === "lob").length,
    internal: yearExitEvents.filter((event) => event.exit_scope === "none").length,
    unclassified: yearExitEvents.filter((event) => event.exit_scope === "unknown").length,
  };
  const accountMovementEvents = yearExitEvents.filter((event) =>
    ["account", "lob", "none"].includes(event.exit_scope),
  );
  const annualAccountMovementReasons = [...accountMovementEvents.reduce((counts, event) => {
    const label = reasonLabel(event.reason);
    counts.set(label, (counts.get(label) ?? 0) + 1);
    return counts;
  }, new Map<string, number>())]
    .map(([label, count]) => ({ label, count }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
  const companyExitCountsByAccount = new Map<number | null, number>();
  for (const event of yearSeparations) {
    companyExitCountsByAccount.set(event.from_account_id, (companyExitCountsByAccount.get(event.from_account_id) ?? 0) + 1);
  }
  const annualCompanyExitsByAccount = [...companyExitCountsByAccount]
    .map(([accountId, count]) => {
      const account = accountId === null
        ? null
        : rows.allAccounts.find((candidate) => candidate.account_id === accountId);
      const accountName = accountId === null
        ? "No account recorded"
        : account
          ? `${account.account_name || account.account_code}${account.is_active ? "" : " (inactive)"}`
          : "Unknown account";
      return { accountId, accountName, count };
    })
    .sort((left, right) => right.count - left.count || left.accountName.localeCompare(right.accountName));
  const separationAnalysis = getSeparationAnalysis(yearSeparations, reportingDate, rows.offboardingHistoryAvailable);

  return {
    ...summary,
    ...separationAnalysis,
    annualExitScopeCounts,
    annualCompanyExitsByAccount,
    annualAccountMovementCount: accountMovementEvents.length,
    annualAccountMovementReasons,
    accounts,
  };
}

/** Builds one account’s workforce and separation summaries, applying the caller’s team-lead scope when present. */
export async function getAccountWorkforce(accountCode: string, period: WorkforcePeriod, chartAnchor?: string | null, scope?: WorkforceScope): Promise<AccountWorkforceOverview | null> {
  const rows = applyWorkforceScope(await readWorkforceRows(), scope);
  const normalizedCode = normalize(accountCode);
  const account = rows.accounts.find((candidate) => normalize(candidate.account_code) === normalizedCode);
  if (!account) return null;

  const assignments = rows.assignments.filter((assignment) => assignment.account_id === account.account_id);
  const accountEmployeeIds = scope?.accounts.find(({ accountCode: managedCode }) =>
    normalize(managedCode) === normalize(account.account_code),
  )?.employeeIds;
  const accountSeparations = accountEmployeeIds
    ? rows.separations.filter((event) => event.employee_id !== null && accountEmployeeIds.includes(event.employee_id))
    : rows.separations;
  const now = new Date();
  const reportingDate = getReportingDate();
  const year = reportingDate.getUTCFullYear();
  const yearSeparations = accountSeparations.filter((event) =>
    event.from_account_id === account.account_id &&
    event.separation_date?.slice(0, 4) === String(year) &&
    event.separation_date.slice(0, 10) <= reportingDate.toISOString().slice(0, 10),
  );
  const separationAnalysis = getSeparationAnalysis(yearSeparations, reportingDate, rows.offboardingHistoryAvailable);
  const currentAssignments = assignments.filter((assignment) => isCurrentAssignment(assignment, now));
  const summary = getSummary(rows.employees, currentAssignments, accountSeparations, rows.statusNames, account.account_id, period, reportingDate, assignments, chartAnchor, rows.offboardingHistoryAvailable);
  const currentEmployeeIds = new Set(currentAssignments.map(({ employee_id }) => employee_id));
  const employees = rows.employees
    .filter((employee) => currentEmployeeIds.has(employee.id))
    .map((employee) => {
      const employeeStatus = employee.status_id ? rows.statusNames.get(employee.status_id) : undefined;
      return {
        id: employee.id,
        employeeCode: employee.employee_code || String(employee.id),
        employeeName: employee.employee_name || "Unnamed employee",
        position: employee.position_id ? rows.positionNames.get(employee.position_id) || "N/A" : "N/A",
        status: statusLabel(employeeStatus),
      };
    })
    .sort((left, right) => left.employeeName.localeCompare(right.employeeName));

  return { ...summary, ...separationAnalysis, accountName: account.account_name || account.account_code, employees };
}
