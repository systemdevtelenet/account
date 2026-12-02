"use client";

import { createBrowserClient } from "@supabase/ssr";

/** Creates the browser Supabase client from the public URL and anonymous key. */
export function createSupabaseBrowserClient(url: string, anonKey: string) {
  return createBrowserClient(url, anonKey);
}
