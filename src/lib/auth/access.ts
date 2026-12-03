import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "../supabase/admin";
import { createSupabaseServerClient } from "../supabase/server";
import { getAccountRoutes } from "../workforce-routes";
import type { WorkforceScope } from "../workforce-scope";

type AccessActorDetails = {
  userId: string;
  employeeId: number;
  employeeName: string | null;
  email: string | null;
  avatarUrl: string | null;
  destination: string;
};

type AccessActor = (AccessActorDetails & {
  role: "admin";
  accountCode: null;
  workforceScope: null;
}) | (AccessActorDetails & {
  role: "team-lead";
  accountCode: string | null;
  workforceScope: WorkforceScope;
});

export type AccessResult =
  | { status: "unauthenticated" }
  | { status: "denied" }
  | { status: "allowed"; actor: AccessActor };

/** Normalizes database role labels before applying role-based access rules. */
function normalizeRole(role: string) {
  return role.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Normalizes account codes so aliases compare consistently in authorization checks. */
function normalizeAccount(accountCode: string) {
  const normalized = accountCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return normalized === "FLEX" ? "FLEXAR" : normalized;
}

/** Checks whether the actor is an administrator or is assigned access to the requested account. */
export function isTeamLeadForAccount(actor: AccessActor, accountCode: string) {
  return actor.role === "admin" || actor.workforceScope.accounts.some(({ accountCode: managedCode }) =>
    normalizeAccount(managedCode) === normalizeAccount(accountCode),
  );
}

type EmployeeIdentity = { id: number; name: string | null; avatarUrl: string | null };

/** Maps a confirmed authenticated email to exactly one employee record before trusting database role data. */
async function resolveEmployeeIdentity(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  userEmail: string | undefined,
  emailConfirmed: boolean,
): Promise<EmployeeIdentity | null> {
  // Auth identifies the signed-in user; the verified email maps that identity to an employee.
  if (!emailConfirmed || !userEmail) return null;

  const normalizedEmail = userEmail.trim().toLowerCase();
  const emailColumns = ["employee_email", "company_email", "personal_email"];
  const matches = await Promise.all(emailColumns.map((column) => admin
    .from("employees")
    .select("id,employee_name,avatar_url")
    .eq(column, normalizedEmail)
    .limit(2)));
  if (matches.some(({ error }) => error)) return null;

  const employees = matches.flatMap(({ data }) => data ?? []);
  const employeeIds = new Set(employees.map(({ id }) => id));
  if (employeeIds.size !== 1) return null;

  const employee = employees.find(({ id }) => id === [...employeeIds][0]);
  if (!employee) return null;

  return {
    id: employee.id,
    name: typeof employee.employee_name === "string" && employee.employee_name.trim()
      ? employee.employee_name.trim()
      : null,
    avatarUrl: typeof employee.avatar_url === "string" ? employee.avatar_url : null,
  };
}

/** Recognizes the supported database labels for team-lead roles. */
function isTeamLeadRole(role: string) {
  return ["TL", "TEAMLEAD", "TEAMLEADER"].includes(normalizeRole(role));
}

/** Checks whether an assignment link is effective on the current reporting date. */
function isCurrentLink(effectiveFrom: string | null, now: Date) {
  if (!effectiveFrom) return true;
  const startsAt = Date.parse(effectiveFrom);
  return !Number.isNaN(startsAt) && startsAt <= now.getTime();
}

/** Builds the team lead’s account and employee allowlist from active assignment records. */
async function resolveTeamLeadScope(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  employeeId: number,
): Promise<WorkforceScope | null> {
  const { data: links, error: linkError } = await admin
    .from("agent_assignments")
    .select("agent_employee_id,account_id,effective_from")
    .eq("team_lead_employee_id", employeeId)
    .is("effective_to", null);
  if (linkError) return null;

  const currentLinks = (links ?? []).filter((link) => isCurrentLink(link.effective_from, new Date()));
  const accountIds = [...new Set(currentLinks
    .map((link) => link.account_id)
    .filter((id): id is number => Number.isSafeInteger(id)))];

  if (accountIds.length === 0) return { accounts: [] };
  const { data: accounts, error: accountError } = await admin
    .from("accounts")
    .select("account_id,account_code")
    .in("account_id", accountIds)
    .eq("is_active", true);
  if (accountError) return null;

  return {
    accounts: (accounts ?? []).map((account) => ({
      accountCode: account.account_code,
      employeeIds: [...new Set(currentLinks
        .filter((link) => link.account_id === account.account_id)
        .map((link) => link.agent_employee_id)
        .filter((id): id is number => Number.isSafeInteger(id)))],
    })),
  };
}

/** Selects a usable avatar URL from the supported authenticated user metadata fields. */
export function readAvatarUrl(metadata: Record<string, unknown> | undefined) {
  for (const key of ["avatar_url", "picture", "avatar", "photo"]) {
    const value = metadata?.[key];
    if (typeof value !== "string" || value.length > 2048) continue;

    try {
      const url = new URL(value);
      if (url.protocol === "http:" || url.protocol === "https:") return value;
    } catch {
      // Ignore malformed metadata instead of passing it to the browser.
    }
  }

  return null;
}

/** Verifies the session identity, resolves its employee record, and derives the actor’s permitted workforce scope. */
export async function resolveUserAccess(
  userId: string,
  userEmail?: string,
  emailConfirmed = false,
  avatarUrl: string | null = null,
): Promise<AccessResult> {
  const admin = createSupabaseAdminClient();
  const employee = await resolveEmployeeIdentity(admin, userEmail, emailConfirmed);
  if (!employee) return { status: "denied" };

  const email = userEmail?.trim().toLowerCase() ?? null;
  const [{ data: employees, error: employeeError }, { data: assignments, error: assignmentError }] = await Promise.all([
    admin.from("employees").select("role_id").eq("id", employee.id).limit(1),
    admin.from("employee_assignments").select("role_id,effective_from").eq("employee_id", employee.id).is("effective_to", null),
  ]);
  const assignmentTableMissing = assignmentError?.code === "PGRST205" || assignmentError?.code === "42P01";
  if (employeeError || (assignmentError && !assignmentTableMissing)) return { status: "denied" };

  const now = new Date();
  const assignmentRoleIds = [...new Set((assignments ?? [])
    .filter((assignment) => isCurrentLink(assignment.effective_from, now))
    .map((assignment) => assignment.role_id)
    .filter((id): id is number => Number.isSafeInteger(id)))];
  const roleIds = assignmentRoleIds.length > 0
    ? assignmentRoleIds
    : [employees?.[0]?.role_id].filter((id): id is number => Number.isSafeInteger(id));
  if (roleIds.length === 0) return { status: "denied" };

  const { data: roleRows, error: roleError } = await admin
    .from("roles")
    .select("role_name")
    .in("role_id", roleIds);
  if (roleError || !roleRows?.length) return { status: "denied" };

  const roles = roleRows.map(({ role_name }) => normalizeRole(String(role_name)));
  if (roles.some((role) => role.endsWith("ADMIN"))) {
    return {
      status: "allowed",
      actor: {
        userId,
        employeeId: employee.id,
        employeeName: employee.name,
        email,
        avatarUrl: readAvatarUrl({ avatar_url: employee.avatarUrl }) ?? avatarUrl,
        role: "admin",
        accountCode: null,
        workforceScope: null,
        destination: "/dashboard",
      },
    };
  }

  if (!roles.some(isTeamLeadRole)) return { status: "denied" };
  const workforceScope = await resolveTeamLeadScope(admin, employee.id);
  if (!workforceScope) return { status: "denied" };
  const accountCode = workforceScope.accounts.length === 1 ? workforceScope.accounts[0].accountCode : null;

  return {
    status: "allowed",
    actor: {
      userId,
      employeeId: employee.id,
      employeeName: employee.name,
      email,
      avatarUrl: readAvatarUrl({ avatar_url: employee.avatarUrl }) ?? avatarUrl,
      role: "team-lead",
      accountCode,
      workforceScope,
      destination: accountCode ? getAccountRoutes(accountCode).overview : "/dashboard",
    },
  };
}

export const getCurrentAccess = cache(async (): Promise<AccessResult> => {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { status: "unauthenticated" };

    return await resolveUserAccess(
      data.user.id,
      data.user.email,
      Boolean(data.user.email_confirmed_at),
      readAvatarUrl(data.user.user_metadata),
    );
  } catch {
    return { status: "denied" };
  }
});

/** Redirects unauthenticated or unauthorized requests and returns the verified actor. */
export async function requireDashboardUser() {
  const access = await getCurrentAccess();
  if (access.status === "unauthenticated") redirect("/login");
  if (access.status === "denied") redirect("/login?error=unauthorized");
  return access.actor;
}

/** Requires dashboard access and redirects single-account team leads to their account dashboard. */
export async function requireDashboardHome() {
  const actor = await requireDashboardUser();
  if (actor.role === "team-lead" && actor.workforceScope.accounts.length === 1) redirect(actor.destination);
  return actor;
}

/** Requires dashboard authentication and redirects actors who cannot access the requested account. */
export async function requireAccountAccess(accountCode: string) {
  const actor = await requireDashboardUser();
  if (!isTeamLeadForAccount(actor, accountCode)) redirect(actor.destination);
  return actor;
}
