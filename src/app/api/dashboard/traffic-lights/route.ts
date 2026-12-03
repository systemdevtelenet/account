import { getCurrentAccess } from "../../../../lib/auth/access";
import { getDashboardTrafficLightsOverview } from "../../../../lib/supabase/traffic-light-analytics";

/** Returns aggregated Traffic Lights data for all accounts the signed-in actor may access. */
export async function GET() {
  const access = await getCurrentAccess();
  if (access.status === "unauthenticated") {
    return Response.json({ error: "Sign in is required." }, { status: 401 });
  }
  if (access.status === "denied") {
    return Response.json({ error: "You cannot access Traffic Lights analytics." }, { status: 403 });
  }

  try {
    const scope = access.actor.role === "team-lead" ? access.actor.workforceScope : undefined;
    const data = await getDashboardTrafficLightsOverview(scope);
    return Response.json(data, {
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } catch {
    return Response.json({ error: "Could not load Traffic Lights analytics." }, { status: 500 });
  }
}
