import type { ReactNode } from "react";
import { requireDashboardUser } from "../../lib/auth/access";

/** Provides the authenticated dashboard shell shared by nested dashboard pages. */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Ensure only authenticated dashboard users can access this route tree.
  await requireDashboardUser();
  return children;
}
