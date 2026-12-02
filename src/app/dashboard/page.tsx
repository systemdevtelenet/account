import { cookies } from "next/headers";
import Dashboard from "../../features/dashboard/Dashboard";
import { requireDashboardHome } from "../../lib/auth/access";

/** Requires dashboard access, reads the saved theme preference, and seeds the main dashboard with the actor’s identity scope. */
export default async function DashboardPage() {
  // Enforce dashboard access on the server before reading or rendering its data.
  const actor = await requireDashboardHome();
  const cookieStore = await cookies();
  // Seed the first render with the saved theme to avoid a light/dark flash.
  // Any value other than "dark" uses the default light theme.
  const initialDarkMode = cookieStore.get("dashboard-theme")?.value === "dark";

  return <Dashboard initialDarkMode={initialDarkMode} assistantStorageScope={actor.userId} />;
}
