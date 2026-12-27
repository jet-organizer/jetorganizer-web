import "server-only";

import { cache } from "react";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";
import { getVerifiedUserId } from "./session";

// Share one verified client within a server request, never between sessions.
export const getVerifiedClient = cache(async () => {
  if (!getSupabaseConfig()) return null;
  const client = await createSupabaseClient();
  return (await getVerifiedUserId(client)) ? client : null;
});
