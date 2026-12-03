import "server-only";

import type { WorkforceScope } from "../workforce-scope";
import { getManilaReportingDate } from "../reporting-date";
import { createSupabaseAdminClient } from "./admin";
import type { TrafficLightsOverview } from "../traffic-lights-types";

type AccountRow = {
  account_id: number;
  account_code: string;
  account_name: string | null;
};

/** Normalizes account codes in the same way as dashboard access checks. */
function normalizeAccountCode(value: string) {
  const normalized = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return normalized === "FLEX" ? "FLEXAR" : normalized;
}

/** Aggregates authorized weekly check-ins in Postgres and returns counts only, never employee details. */
export async function getDashboardTrafficLightsOverview(
  scope?: WorkforceScope,
  requestedAccountCode?: string,
): Promise<TrafficLightsOverview> {
  const admin = createSupabaseAdminClient();
  const { data: accounts, error: accountsError } = await admin
    .from("accounts")
    .select("account_id,account_code,account_name")
    .eq("is_active", true)
    .order("account_name", { ascending: true });

  if (accountsError) throw new Error("Could not load accounts for Traffic Lights analytics.");

  const scopedAccounts = scope
    ? (accounts ?? []).flatMap((account: AccountRow) => {
      const scopedAccount = scope.accounts.find(({ accountCode }) =>
        normalizeAccountCode(accountCode) === normalizeAccountCode(account.account_code),
      );
      return scopedAccount ? [{ ...account, employee_ids: scopedAccount.employeeIds }] : [];
    })
    : (accounts ?? []).map((account: AccountRow) => ({ ...account, employee_ids: null }));
  const permittedAccounts = requestedAccountCode
    ? scopedAccounts.filter((account) => normalizeAccountCode(account.account_code) === normalizeAccountCode(requestedAccountCode))
    : scopedAccounts;

  const { data, error } = await admin.rpc("get_dashboard_traffic_lights", {
    p_account_scopes: permittedAccounts.map((account) => ({
      account_id: account.account_id,
      account_code: account.account_code,
      account_name: account.account_name ?? account.account_code,
      employee_ids: account.employee_ids,
    })),
    p_today: getManilaReportingDate(),
  });

  if (error) {
    console.error("[traffic-lights-analytics] Database aggregation failed", {
      code: error.code,
      message: error.message,
    });
    throw new Error("Could not load Traffic Lights analytics.");
  }

  return data as TrafficLightsOverview;
}
