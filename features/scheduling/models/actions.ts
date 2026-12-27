"use server";

import { revalidatePath } from "next/cache";
import { getScheduleSession } from "./access";
import type { CurrencyReport } from "./currency";
import {
  conflictingEvents,
  maintenanceEnd,
  payloadSizeError,
  validate,
  validDate,
  type Contact,
  type Payload,
  type Target,
} from "./calendar";

export async function openEvent(id: string): Promise<(Target & Payload) | null> {
  const session = await getScheduleSession();
  if (!session) return null;
  const { data, error } = await session.client.rpc("read_schedule", { event_id: id });
  return error || !data?.[0]?.details ? null : data[0];
}

export async function changeEvent(
  plane: string,
  target: Target | null,
  payload: Payload | null,
  allowOverlap = false,
) {
  const session = await getScheduleSession(true);
  const denied = "Your access has changed. Reload the calendar.";
  if (
    !session ||
    !session.access.planes.some((p) => p.id === plane) ||
    (!session.access.isAccount && payload?.kind === "Maintenance")
  )
    return denied;
  if (payload) {
    const message = payloadSizeError(payload) ?? validate(payload);
    if (message) return message;
  }
  const { error } = await session.client.rpc("change_schedule", {
    plane_id: plane,
    event_id: target?.id ?? null,
    expected_revision: target?.revision ?? null,
    payload,
    allow_overlap: allowOverlap,
  });
  if (error?.code === "42501") return denied;
  if (error?.code === "P0002") return "This event has changed or was deleted. Reopen the calendar.";
  if (error?.code === "23P01" && payload) {
    const start = payload.kind === "Flight" ? payload.details.legs[0].date : payload.details.start;
    const end = payload.kind === "Flight" ? payload.details.legs.at(-1)!.date : maintenanceEnd(payload.details);
    return { start, end, conflicts: await readConflicts(session, plane, target?.id, payload.kind, start, end) };
  }
  if (error) return "Unable to save this change. Check your event details and try again.";
  revalidatePath("/app/scheduling");
  revalidatePath("/app/logbooks/aircraft");
  return null;
}

export async function findPassengers(plane: string, term: string): Promise<Contact[]> {
  const session = await getScheduleSession();
  if (!session || term.trim().length < 3 || term.length > 100) return [];
  const { data, error } = await session.client.rpc("schedule_passengers", { plane_id: plane, term });
  if (error) throw new Error("Passenger search is unavailable.");
  return data;
}

async function readConflicts(
  session: NonNullable<Awaited<ReturnType<typeof getScheduleSession>>>,
  plane: string,
  id: string | undefined,
  kind: Payload["kind"],
  start: string,
  end: string,
) {
  const { data, error } = await session.client.rpc("read_schedule", { first_day: start });
  if (error) return null;
  return conflictingEvents(data ?? [], plane, id, kind, start, end);
}

export async function loadConflictPage(
  plane: string,
  id: string | undefined,
  kind: Payload["kind"],
  start: string,
  end: string,
) {
  const session = await getScheduleSession(true);
  if (
    !session ||
    !session.access.planes.some((p) => p.id === plane) ||
    !validDate(start) ||
    !validDate(end) ||
    start > end ||
    (kind !== "Flight" && !(kind === "Maintenance" && session.access.isAccount))
  )
    return null;
  return readConflicts(session, plane, id, kind, start, end);
}

export async function checkLandingCurrency(plane: string, pilots: string[], days: string[]): Promise<CurrencyReport | null> {
  if (!Array.isArray(pilots) || !pilots.length || pilots.length > 2 ||
    !Array.isArray(days) || !days.length || days.length > 10 || !days.every(validDate)) return null;
  const session = await getScheduleSession();
  if (!session) return null;
  const { data, error } = await session.client.rpc("landing_currency", { plane_id: plane, pilots, days });
  return error ? null : data;
}
