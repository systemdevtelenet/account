import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Reads the Supabase server configuration and fails clearly when required environment values are missing. */
function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error("Supabase URL and anon key are required.");
  }

  return { url, anonKey };
}

/** Creates a request-scoped Supabase client that reads and writes the current server session cookies. */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, anonKey } = getSupabaseConfig();

  return createServerClient(url, anonKey, {
    cookies: {
      /** Exposes the request’s current cookies to the Supabase session client. */
      getAll() {
        return cookieStore.getAll();
      },
      /** Persists refreshed auth cookies when this request context permits cookie writes. */
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies; Route Handlers can.
        }
      },
    },
  });
}
