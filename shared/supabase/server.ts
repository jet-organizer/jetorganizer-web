import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getSupabaseConfig, sessionCookieOptions } from "./config";

export async function createSupabaseClient() {
  const config = getSupabaseConfig();

  if (!config) {
    throw new Error("Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to use Supabase.");
  }

  // Supabase checks session expiry against the current time.
  await connection();
  const cookieStore = await cookies();

  return createServerClient(config.url, config.publishableKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Proxy refreshes the session before Server Components read its cookies.
        }
      },
    },
  });
}
