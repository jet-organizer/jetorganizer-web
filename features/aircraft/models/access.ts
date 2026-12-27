import "server-only";

import { cache } from "react";
import { getVerifiedClient } from "@/features/auth/models/verified-client";
import { allRows } from "@/shared/supabase/all-rows";
import type { Aircraft } from "./aircraft";
import { aircraftDefaults, type InitialAircraft } from "./aircraft-data";
import { aircraftSpecs } from "./catalog";

export type Fleet = { id: string; name: string; canManage: boolean; owners: Record<string, string> };

export const getAircraftSession = cache(async (includeOwners = false) => {
  const client = await getVerifiedClient();
  if (!client) return null;
  const { data, error } = await client.rpc("aircraft_access", { include_owners: includeOwners });
  if (error || !data) return null;
  const fleet: Fleet = { ...data, owners: data.owners ?? {} };
  return { client, fleet };
});

type Session = NonNullable<Awaited<ReturnType<typeof getAircraftSession>>>;

export async function loadAircraft({client, fleet}: Session) {
  const records = await allRows((from, to) => client.from("aircraft")
    .select("id, revision, registration, aircraft_type, aircraft_owner_id, owner_name, status, next_maintenance_date")
    .eq("account_id", fleet.id).order("registration").range(from, to));
  return records?.map((row): Aircraft => ({
    id: row.id, revision: row.revision, registration: row.registration, type: row.aircraft_type,
    owner: fleet.owners[row.aircraft_owner_id] ?? row.owner_name,
    status: row.status === "active" ? "Active" : "Inactive",
    hasScheduledMaintenance: Boolean(row.next_maintenance_date),
  }));
}

export async function loadAircraftDetails({client, fleet}: Session, id: string): Promise<InitialAircraft | null> {
  const {data, error} = await client.from("aircraft").select("*, airport:airports(*)")
    .eq("account_id", fleet.id).eq("id", id).maybeSingle();
  if (error && error.code !== "22P02") throw new Error("Aircraft details could not be loaded.");
  const spec = data && aircraftSpecs.get(data.aircraft_type);
  if (!data || !spec) return null;
  return { id, revision: data.revision, airport: data.airport, fields: aircraftDefaults(data, spec) };
}
