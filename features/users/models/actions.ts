"use server";

import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { usersPath } from "@/features/dashboard/navigation";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { getDirectorySession } from "./access";
import { readUser } from "./directory";
import { readActivity, type ActivityOperation, type ActivityRecord } from "./pilot-activity";

const denied = "You don’t have permission to make this change.";
const duplicate = "This email is already registered or has an invitation in progress.";
const unavailable = "Invitations are unavailable. Contact your administrator.";

function failure(code?: string) {
  switch (code) {
    case "J1801": return "Keep at least one active superadmin with access to Users in this organization.";
    case "J1802": return "An aircraft is no longer available for this user. Reload the directory and check the selection.";
    case "J1803": return "Select at least one valid aircraft type rating from the catalog.";
    case "J1804": return "Each assigned aircraft must match one of the pilot’s type ratings.";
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
  if ((await getVerifiedSession())?.profile) return "Invitations are disabled in local test mode.";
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
      revalidatePath("/app/scheduling");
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

export async function manageActivity(
  target: string, operation: ActivityOperation, record?: Pick<ActivityRecord, "id" | "revision">, form?: FormData,
): Promise<{ rows: ActivityRecord[] } | { error: string }> {
  const session = await getDirectorySession();
  if (!session || !["admin", "superadmin"].includes(session.actor.level)) return { error: denied };
  let payload = null;
  if (operation === "create" || operation === "edit") {
    if (!form) return { error: "Enter the activity details." };
    const result = readActivity(form, new Date().toISOString().slice(0, 10));
    if ("error" in result) return result;
    payload = result.data;
  }
  const { data, error } = await session.client.rpc("manage_pilot_activity", {
    target, operation, record_id: record?.id ?? null, expected_revision: record?.revision ?? null, payload,
  });
  if (error) {
    if (error.code === "23P01") return { error: "Aircraft Logbooks already covers this date and type. Review the completed legs there before adding Account totals." };
    if (error.code === "23505") return { error: "Activity already exists for this date, type and source. Edit the existing totals." };
    if (error.code === "40001") return { error: "This entry changed. Reopen pilot activity before trying again." };
    if (error.code === "23503") return { error: "Choose an aircraft type from the catalog." };
    if (error.code === "42501") return { error: denied };
    return { error: "Unable to access pilot activity. Check the details and try again." };
  }
  if (operation !== "list") revalidatePath("/app/scheduling");
  return { rows: data };
}
