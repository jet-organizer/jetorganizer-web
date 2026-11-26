import "server-only";

import { getVerifiedUserId } from "@/features/auth/models/session";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";

export async function getAccountProvisioningClient() {
  if (!getSupabaseConfig()) return null;

  const client = await createSupabaseClient();
  const userId = await getVerifiedUserId(client);
  if (!userId) return null;

  const [profile, role] = await Promise.all([
    client.from("users").select("id").eq("id", userId).eq("user_type", "jetorg").eq("status", "active").maybeSingle(),
    client.from("user_roles").select("role_code").eq("user_id", userId).eq("role_code", "superadmin").maybeSingle(),
  ]);
  return profile.data && role.data ? client : null;
}
