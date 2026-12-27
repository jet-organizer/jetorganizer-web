"use server";

import { revalidatePath } from "next/cache";
import { aircraftPath } from "@/features/dashboard/navigation";
import { getAircraftSession } from "./access";
import { aircraftPayload, type AircraftTarget, type Fields } from "./aircraft-data";
import { aircraftSpecs } from "./catalog";

const denied = "Your account or permissions have changed. Reload the page.";
const stale = "This aircraft changed or was deleted. Reload the page before trying again.";

export async function saveAircraft(account: string, fields: Fields, target?: AircraftTarget) {
  const session = await getAircraftSession(true);
  if (!session?.fleet.canManage || session.fleet.id !== account) return denied;
  const {client, fleet} = session;
  const input: Fields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value !== "string") return "Invalid aircraft details.";
    input[key] = value.trim();
  }
  if (!Object.hasOwn(fleet.owners, input.owner)) return "Select an active aircraft owner in your account.";
  const spec = aircraftSpecs.get(input.type);
  if (!spec) return "Select an aircraft type from the catalog.";
  let payload;
  try {
    payload = aircraftPayload(input, spec, Boolean(target));
  } catch (error) {
    return error instanceof Error ? error.message : "Check the aircraft details.";
  }
  const table = client.from("aircraft");
  const query = target ? table.update(payload).eq("id", target.id).eq("revision", target.revision)
    .eq("account_id", fleet.id) : table.insert(payload);
  const {data, error} = await query.select("id").maybeSingle();
  if (error?.code === "23505") return "This registration already exists in your account.";
  if (error?.code === "23503") return "Check the aircraft type, owner and home base.";
  if (error?.code === "42501") return denied;
  if (error) return "The aircraft could not be saved. Check the fields and try again.";
  if (!data) return stale;
  revalidatePath(aircraftPath, "layout");
  revalidatePath("/app/scheduling");
  return null;
}

export async function deleteAircraft(target: AircraftTarget) {
  const session = await getAircraftSession();
  if (!session?.fleet.canManage) return denied;
  const {data, error} = await session.client.from("aircraft").delete()
    .eq("id", target.id).eq("revision", target.revision).eq("account_id", session.fleet.id)
    .select("id").maybeSingle();
  if (error?.code === "23503") return "This aircraft is linked to other records and cannot be deleted.";
  if (error) return "The aircraft could not be deleted. Try again.";
  if (!data) return stale;
  revalidatePath(aircraftPath);
  revalidatePath("/app/scheduling");
  return null;
}
