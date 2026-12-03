import { getCurrentAccess, isTeamLeadForAccount } from "../../../../../lib/auth/access";
import { createSupabaseAdminClient } from "../../../../../lib/supabase/admin";
import { getAccountRoster } from "../../../../../lib/supabase/roster-data";

const VALID_VALUES = ["None", "Okay", "Shaky", "Terminated", "Resigned", "Account Removed"] as const;
type TrafficLightValue = (typeof VALID_VALUES)[number];

/** Gets the current date in the business timezone so future assessments cannot be persisted. */
function getManilaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

/** Returns the last day of the current Manila calendar week (Monday through Sunday). */
function getManilaWeekEnd(today: string) {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7));
  return date.toISOString().slice(0, 10);
}

/** Rejects a future assessment only when it falls outside the current calendar week. */
function isFutureWeek(date: string, today: string) {
  return date > today && date > getManilaWeekEnd(today);
}

/** Validates a year-month query value and returns its UTC first day and following month. */
function parseMonth(value: string | null) {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  const start = new Date(`${value}-01T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 7) !== value) return null;
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return { value, start: value + "-01", end: end.toISOString().slice(0, 10) };
}

/** Resolves the account and applies the caller's employee allowlist when the actor is a team lead. */
async function getAuthorizedRoster(accountCode: string) {
  const access = await getCurrentAccess();
  if (access.status === "unauthenticated") return { response: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  if (access.status !== "allowed" || !isTeamLeadForAccount(access.actor, accountCode)) {
    return { response: Response.json({ error: "You cannot access Traffic Lights for this account." }, { status: 403 }) };
  }

  const scope = access.actor.role === "team-lead" ? access.actor.workforceScope : undefined;
  const roster = await getAccountRoster(accountCode, scope);
  if (!roster.accountId) return { response: Response.json({ error: "No matching database account was found." }, { status: 404 }) };
  return { access, roster };
}

/** Loads the current account roster and saved statuses for each Friday in the requested month. */
export async function GET(request: Request, { params }: { params: Promise<{ accountId: string }> }) {
  try {
    const { accountId } = await params;
    const authorized = await getAuthorizedRoster(accountId);
    if ("response" in authorized) return authorized.response;

    const month = parseMonth(new URL(request.url).searchParams.get("month"));
    if (!month) return Response.json({ error: "Choose a valid month." }, { status: 400 });

    const employeeIds = authorized.roster.employees.map(({ id }) => id);
    const admin = createSupabaseAdminClient();
    const { data, error } = employeeIds.length
      ? await admin.rpc("get_account_traffic_light_entries", {
        p_account_id: authorized.roster.accountId,
        p_month_start: month.start,
        p_month_end: month.end,
        p_employee_ids: employeeIds,
      })
      : { data: [], error: null };

    if (error) {
      console.error("[traffic-lights] Could not load account entries", { code: error.code, message: error.message });
      return Response.json({ error: "Traffic Lights storage is unavailable. Apply the account traffic lights database migration." }, { status: 503 });
    }

    return Response.json({
      accountId: authorized.roster.accountId,
      accountName: authorized.roster.accountName,
      month: month.value,
      employees: authorized.roster.employees,
      entries: data ?? [],
    }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("[traffic-lights] Request failed", error);
    return Response.json({ error: "Could not load Traffic Lights data." }, { status: 500 });
  }
}

/** Saves one employee's assessment after verifying account membership, Friday date, and allowed value. */
export async function PUT(request: Request, { params }: { params: Promise<{ accountId: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: "This request must come from Operation System." }, { status: 403 });
  }

  try {
    const { accountId } = await params;
    const authorized = await getAuthorizedRoster(accountId);
    if ("response" in authorized) return authorized.response;
    if (authorized.access.status !== "allowed") return Response.json({ error: "Sign in is required." }, { status: 401 });

    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "Invalid Traffic Lights entry." }, { status: 400 });
    }
    const input = body as Record<string, unknown>;

    if (input.entries !== undefined) {
      if (!Array.isArray(input.entries) || input.entries.length === 0 || input.entries.length > 1000) {
        return Response.json({ error: "Submit between 1 and 1,000 Traffic Lights changes." }, { status: 400 });
      }

      const visibleEmployees = new Set(authorized.roster.employees.map(({ id }) => id));
      const uniqueKeys = new Set<string>();
      const normalizedEntries: { employeeId: number; assessmentDate: string; value: TrafficLightValue; remarks: string }[] = [];
      const today = getManilaDate();

      for (const candidate of input.entries) {
        if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
          return Response.json({ error: "Invalid Traffic Lights change." }, { status: 400 });
        }
        const entry = candidate as Record<string, unknown>;
        const entryDate = entry.assessment_date;
        const entryValue = entry.value === null || (typeof entry.value === "string" && entry.value.trim() === "")
          ? "None"
          : entry.value;
        const parsedEntryDate = typeof entryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entryDate)
          ? new Date(`${entryDate}T00:00:00.000Z`)
          : null;
        if (typeof entryDate === "string" && isFutureWeek(entryDate, today)) {
          return Response.json({ error: "Friday entries outside the current week cannot be edited yet." }, { status: 400 });
        }
        const key = `${entry.employee_id}:${entryDate}`;
        if (!Number.isSafeInteger(entry.employee_id) || !visibleEmployees.has(entry.employee_id as number) ||
            !parsedEntryDate || Number.isNaN(parsedEntryDate.getTime()) || parsedEntryDate.toISOString().slice(0, 10) !== entryDate ||
            parsedEntryDate.getUTCDay() !== 5 || !VALID_VALUES.includes(entryValue as TrafficLightValue) ||
            typeof entry.remarks !== "string" || entry.remarks.length > 2000 || uniqueKeys.has(key)) {
          return Response.json({ error: "Choose unique assigned employees, valid Friday dates, statuses, and remarks." }, { status: 400 });
        }
        uniqueKeys.add(key);
        normalizedEntries.push({
          employeeId: entry.employee_id as number,
          assessmentDate: entryDate as string,
          value: entryValue as TrafficLightValue,
          remarks: (entry.remarks as string).trim(),
        });
      }

      const admin = createSupabaseAdminClient();
      const savedEntries: unknown[] = [];
      for (let index = 0; index < normalizedEntries.length; index += 25) {
        const chunk = normalizedEntries.slice(index, index + 25);
        const results = await Promise.all(chunk.map((entry) => admin.rpc("save_account_traffic_light_entry", {
          p_account_id: authorized.roster.accountId,
          p_employee_id: entry.employeeId,
          p_assessment_date: entry.assessmentDate,
          p_value: entry.value,
          p_remarks: entry.remarks,
          p_updated_by_employee_id: authorized.access.actor.employeeId,
        })));
        const failedResult = results.find(({ error }) => error);
        if (failedResult?.error) {
          console.error("[traffic-lights] Could not save draft batch", { code: failedResult.error.code, message: failedResult.error.message });
          return Response.json({ error: "Could not save all Traffic Lights changes. Your drafts are still available to retry." }, { status: 500 });
        }
        for (const result of results) {
          const records = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
          savedEntries.push(...records);
        }
      }

      return Response.json({ entries: savedEntries }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
    }

    const employeeId = input.employeeId;
    const bulkEmployeeIds = input.employeeIds;
    const assessmentDate = input.assessmentDate;
    const value = input.value === null || (typeof input.value === "string" && input.value.trim() === "")
      ? "None"
      : input.value;
    const remarks = input.remarks;
    const parsedDate = typeof assessmentDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(assessmentDate)
      ? new Date(`${assessmentDate}T00:00:00.000Z`)
      : null;

    const today = getManilaDate();
    if (typeof assessmentDate === "string" && isFutureWeek(assessmentDate, today)) {
      return Response.json({ error: "Friday entries outside the current week cannot be edited yet." }, { status: 400 });
    }

    if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== assessmentDate ||
        parsedDate.getUTCDay() !== 5 || !VALID_VALUES.includes(value as TrafficLightValue)) {
      return Response.json({ error: "Choose an assigned employee, a Friday, and a valid status or remark." }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    if (Array.isArray(bulkEmployeeIds)) {
      const uniqueIds = [...new Set(bulkEmployeeIds)];
      const visibleEmployees = new Set(authorized.roster.employees.map(({ id }) => id));
      if (uniqueIds.length === 0 || uniqueIds.length > 1000 ||
          uniqueIds.some((id) => !Number.isSafeInteger(id) || !visibleEmployees.has(id as number))) {
        return Response.json({ error: "Choose employees from this account." }, { status: 400 });
      }
      const { data, error } = await admin.rpc("bulk_save_account_traffic_light_entries", {
        p_account_id: authorized.roster.accountId,
        p_employee_ids: uniqueIds,
        p_assessment_date: assessmentDate,
        p_value: value,
        p_updated_by_employee_id: authorized.access.actor.employeeId,
      });
      if (error) {
        console.error("[traffic-lights] Could not bulk save account entries", { code: error.code, message: error.message });
        return Response.json({ error: "Could not apply the bulk Traffic Lights update." }, { status: 500 });
      }
      return Response.json({ updatedCount: data }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
    }

    if (!Number.isSafeInteger(employeeId) || !authorized.roster.employees.some(({ id }) => id === employeeId) ||
        typeof remarks !== "string" || remarks.length > 2000) {
      return Response.json({ error: "Choose an assigned employee and a valid remark." }, { status: 400 });
    }

    const { data, error } = await admin.rpc("save_account_traffic_light_entry", {
      p_account_id: authorized.roster.accountId,
      p_employee_id: employeeId,
      p_assessment_date: assessmentDate,
      p_value: value,
      p_remarks: remarks.trim(),
      p_updated_by_employee_id: authorized.access.actor.employeeId,
    });

    if (error) {
      console.error("[traffic-lights] Could not save account entry", { code: error.code, message: error.message });
      return Response.json({ error: "Could not save the Traffic Lights entry." }, { status: 500 });
    }

    return Response.json({ entry: Array.isArray(data) ? data[0] : data }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("[traffic-lights] Save request failed", error);
    return Response.json({ error: "Could not save the Traffic Lights entry." }, { status: 500 });
  }
}
