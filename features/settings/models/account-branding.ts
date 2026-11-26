import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export const accountLogoBucket = "account-logos";
export const accountLogoTypes = ["image/png", "image/jpeg", "image/webp"] as const;

type AccountBranding = {
  id: string;
  account_name: string;
  brand_color: string | null;
  logo_path: string | null;
};

export async function getAccountBranding(client: SupabaseClient): Promise<AccountBranding | null> {
  // Row-level security limits the result to the signed-in user's active account.
  const { data } = await client
    .from("accounts")
    .select("id, account_name, brand_color, logo_path")
    .maybeSingle();

  return data;
}

export async function canManageAccountBranding(client: SupabaseClient, userId: string) {
  const [profile, role] = await Promise.all([
    client.from("users").select("id")
      .eq("id", userId).eq("user_type", "account").eq("status", "active").maybeSingle(),
    client.from("user_roles").select("role_code")
      .eq("user_id", userId).eq("role_code", "admin").maybeSingle(),
  ]);

  return Boolean(profile.data && role.data);
}

export function getAccountLogoUrl(path: string | null) {
  return path ? `/app/branding/logo/${path.slice(path.lastIndexOf("/") + 1)}` : undefined;
}
