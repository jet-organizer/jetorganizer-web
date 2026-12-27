"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";

const expired = "This invitation is invalid or expired. Ask your administrator for a new invitation.";

export async function acceptInvitation(form: FormData) {
  const config = getSupabaseConfig();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = form.get("password");
  if (!config) return "Sign-in is currently unavailable.";
  if (typeof password !== "string" || password.length < 8 || password !== form.get("confirm")) {
    return "Enter matching passwords with at least 8 characters.";
  }

  // Keep the invitation separate from any session already open in this browser.
  const invite = createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await invite.auth.setSession({
    access_token: String(form.get("access") ?? ""),
    refresh_token: String(form.get("refresh") ?? ""),
  });
  if (error || !data.user?.invited_at || !data.session) return expired;
  if (data.user.email?.toLowerCase() !== email) return "Enter the email address that received the invitation.";
  const { data: access, error: accessError } = await invite.rpc("directory_access");
  if (accessError || !access) return "This account is unavailable. Contact your administrator.";
  const updated = await invite.auth.updateUser({ password });
  if (updated.error) return updated.error.code === "weak_password" ? "Choose a stronger password and try again." : expired;

  const { data: current } = await invite.auth.getSession();
  if (!current.session) redirect("/auth");
  const client = await createSupabaseClient();
  const result = await client.auth.setSession(current.session);
  if (result.error) redirect("/auth");
  redirect("/app");
}
