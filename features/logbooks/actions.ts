"use server";

import { matchesAttachment, validateUploads } from "@/features/crew/models/record";
import { revalidatePath } from "next/cache";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { operations, validateClose, type Logbook, type Operation, type Values } from "./logbooks";

export async function changeLogbook(
  target: Pick<Logbook, "event_id" | "route_key" | "revision">, operation: Operation, values: Values, reason: string, files: FormData,
) {
  const session = await getScheduleSession();
  const denied = "You cannot change this logbook. Check your permissions and pilot assignments.";
  if (!session || !operations.includes(operation)) return denied;
  if (["request", "reject", "void"].includes(operation) && (!reason.trim() || reason.length > 1000))
    return "Enter a reason of up to 1,000 characters.";
  if (operation === "close" || operation === "request") {
    const message = validateClose(values, new Date().toISOString().slice(0, 10));
    if (message) return message;
  }
  const receipts = files.getAll("receipt");
  if (!receipts.every(file => file instanceof File)) return "Invalid fuel receipt.";
  const warning = validateUploads(receipts);
  if (warning) return warning;
  const uploads = [];
  for (const file of receipts) {
    if (!await matchesAttachment(file, file.size)) return "The fuel receipt does not match its file type.";
    uploads.push({ name: file.name, mime: file.type, data: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }
  // The RPC derives role, scope and eligibility again under lock. Approval accepts no replacement values.
  const payload = ["draft", "close", "request"].includes(operation) ? { ...values, uploads, reason } : { reason };
  const { error } = await session.client.rpc("change_aircraft_logbook", {
    trip: target.event_id, route: target.route_key, expected_revision: target.revision, operation, payload,
  });
  if (error?.code === "42501") return denied;
  if (error?.code === "23P01") return "Account totals already exist for this pilot, date and type. Review them in Users → Pilot activity.";
  if (error?.code === "40001" || error?.code === "23505") return "The flight or logbook changed. Reload this page before trying again.";
  if (error?.code === "23514") return "Check the changes, flight times and available fuel. Totals cannot be negative.";
  if (error) return "Unable to save this logbook. Check the details and try again.";
  for (const path of ["logbooks/aircraft", "accounts/users", "scheduling", "aircraft"])
    revalidatePath("/app/" + path);
  return null;
}
