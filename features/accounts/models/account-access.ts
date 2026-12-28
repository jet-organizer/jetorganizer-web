import "server-only";

import { getVerifiedSession } from "@/features/auth/models/verified-client";

export async function getAccountProvisioningClient() {
  const session = await getVerifiedSession();
  if (!session) return null;
  const { client, userId } = session;

  const [profile, role] = await Promise.all([
    client.from("users").select("id").eq("id", userId).eq("user_type", "jetorg").eq("status", "active").maybeSingle(),
    client.from("user_roles").select("role_code").eq("user_id", userId).eq("role_code", "superadmin").maybeSingle(),
  ]);
  return profile.data && role.data ? client : null;
}
