"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedClient } from "@/features/auth/models/verified-client";
import type { Permission, SignoffSettings } from "./signoff-policy";

export async function loadSignoffSettings(before: number | null = null): Promise<SignoffSettings | null | undefined> {
  const client = await getVerifiedClient();
  if (!client) return null;
  const { data, error } = await client.rpc("maintenance_signoff_settings", { before_revision: before });
  if (error?.code === "PGRST202") return null;
  if (error) return undefined;
  return data;
}

export async function saveSignoffSettings(account: string, revision: number, selections: Permission[], extended: boolean) {
  const client = await getVerifiedClient();
  if (!client) return { error: "Sign in again to update permissions." };
  const { data, error } = await client.rpc("save_maintenance_signoff_settings", {
    expected_account: account, expected_revision: revision, selections: extended ? { permissions: selections } : selections,
  });
  if (error || !data) {
    if (error?.code === "40001") return { error: "Permissions changed. Reload and review the latest settings." };
    if (error?.code === "42501") return { error: "You no longer have access. Reload to check your account." };
    return { error: "Could not save permissions. Try again." };
  }
  revalidatePath("/app/settings");
  return { error: null };
}
