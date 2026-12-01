/** Database-derived per-account member allowlist for team-lead workforce reads. */
export type WorkforceScope = {
  accounts: Array<{
    accountCode: string;
    employeeIds: number[];
  }>;
};
