import "server-only";
import { cache } from "react";
import { getVerifiedClient } from "@/features/auth/models/verified-client";
import { getDirectorySession } from "@/features/users/models/access";
import { canPreviewSchedule } from "./visibility";
import type { Access } from "./calendar";

export const getScheduleSession = cache(async (withFleet = false) => {
  const client = await getVerifiedClient();
  if (!client) return null;
  const { data, error } = await client.rpc("scheduling_access", { with_fleet: withFleet });
  return error || !data ? null : { client, access: data as Access };
});

// Preview is a presentation option only. Server actions always require a real schedule session.
export const getSchedulePage = cache(async (withFleet = false) => {
  const session = await getScheduleSession(withFleet);
  if (session) return { mode: "live" as const, session };

  const directory = await getDirectorySession();
  return canPreviewSchedule(directory?.actor, process.env.NODE_ENV) ? { mode: "preview" as const } : null;
});
