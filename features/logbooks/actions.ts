"use server";

import { revalidatePath } from "next/cache";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { getDirectorySession } from "@/features/users/models/access";
import { readCompletedCounts } from "@/features/users/models/pilot-activity";
import type { Logbook, Operation } from "./logbooks";

export async function changeLogbook(
  target: Pick<Logbook, "event_id" | "route_key" | "revision">, operation: Operation, form: FormData,
) {
  const session = await getScheduleSession();
  const directory = await getDirectorySession();
  const denied = "You cannot change this logbook. Check your permissions and pilot assignments.";
  if (!session || !directory || !["admin", "superadmin"].includes(directory.actor.level)) return denied;
  let payload = null;
  if (operation !== "delete") {
    const result = readCompletedCounts(form, new Date().toISOString().slice(0, 10));
    if ("error" in result) return result.error;
    const member = form.get("member");
    if (!member) return "Select the pilot who performed the landing.";
    if (!result.data.landing_day && !result.data.landing_night) return "Enter at least one landing.";
    payload = { ...result.data, member };
  }
  const { error } = await session.client.rpc("change_aircraft_logbook", {
    trip: target.event_id, route: target.route_key, expected_revision: target.revision, operation, payload,
  });
  if (error?.code === "42501") return denied;
  if (error?.code === "23P01") return "Account totals already exist for this pilot, date and type. Review them in Users → Pilot activity before recording these legs. Nothing was changed.";
  if (error?.code === "40001" || error?.code === "23505") return "The flight or logbook changed. Reload this page before trying again.";
  if (error) return "Unable to save this logbook. Check the details and try again.";
  revalidatePath("/app/logbooks/aircraft");
  revalidatePath("/app/accounts/users");
  revalidatePath("/app/scheduling");
  return null;
}
