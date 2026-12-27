import "server-only";
import { cache } from "react";
import { getVerifiedClient } from "@/features/auth/models/verified-client";
import type { Access } from "./calendar";

export const getScheduleSession = cache(async (withFleet = false) => {
  const client = await getVerifiedClient();
  if (!client) return null;
  const { data, error } = await client.rpc("scheduling_access", { with_fleet: withFleet });
  return error || !data ? null : { client, access: data as Access };
});
