"use server";

import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { usersPath } from "@/features/dashboard/navigation";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { getDirectorySession } from "./access";
import { readUser } from "./directory";

const denied = "You don’t have permission to make this change.";
const duplicate = "This email is already registered or has an invitation in progress.";
const unavailable = "Invitations are unavailable. Contact your administrator.";

function failure(code?: string) {
  switch (code) {
    case "J1801": return "Keep at least one active superadmin with access to Users in this organization.";
    case "23505": case "email_exists": case "user_already_exists": return duplicate;
    case "40001": return "This user changed. Reload the page before trying again.";
    case "42501": return denied;
    case "23503": return "This user still owns linked records. Reassign them first.";
    case "email_address_not_authorized": return "Email delivery to this address is unavailable. Ask your administrator to configure SMTP.";
    case "over_email_send_rate_limit": return "Too many invitations. Please try again later.";
    default: return "The change could not be saved. Reload the directory and try again.";
  }
}

async function invite(actorId: string, address: string, details: object) {
  const config = getSupabaseConfig();
  const secret = process.env.SUPABASE_SECRET_KEY;
  const base = process.env.APP_URL;
  if (!config || !secret || !base) return unavailable;
  const redirect = new URL("/auth/invite", base);
  const local = ["localhost", "127.0.0.1"].includes(redirect.hostname);
  if (redirect.protocol !== "https:" && !(local && redirect.protocol === "http:")) return unavailable;
  const admin = createClient(config.url, secret, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: token, error } = await admin.rpc("prepare_directory_invite", { actor_id: actorId, address, details });
  if (error || !token) return failure(error?.code);
  try {
    const result = await admin.auth.admin.inviteUserByEmail(address, {
      data: { jet_invite: token }, redirectTo: redirect.href,
    });
    if (result.error) return failure(result.error.code);
    if (result.data.user?.user_metadata.jet_invite !== token) return duplicate;
    return null;
  } finally {
    // A successful insert already consumed the ticket. Failed requests must be retryable.
    await admin.rpc("cancel_directory_invite", { token });
  }
}

export async function changeUser(operation: "invite" | "edit" | "delete", form: FormData) {
  const session = await getDirectorySession();
  if (!session || !["superadmin", "admin"].includes(session.actor.level)) return denied;
  const { actor, client } = session;
  let details = null;
  if (operation === "delete") {
    if (actor.level !== "superadmin" || form.get("id") === actor.id) return denied;
  } else {
    if (operation !== "invite" && operation !== "edit") return denied;
    const input = readUser(form, actor, operation === "edit");
    if (!input.details) return input.error;
    if (operation === "invite") {
      const message = await invite(actor.id, input.email, input.details);
      if (message) return message;
      revalidatePath(usersPath);
      return null;
    }
    details = input.details;
  }
  const { error } = await client.rpc("change_directory_user", {
    target_id: form.get("id"), expected_revision: form.get("revision"), details, remove_user: operation === "delete",
  });
  if (error) return failure(error.code);
  revalidatePath("/app", "layout");
  return null;
}
