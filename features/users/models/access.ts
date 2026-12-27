import "server-only";

import { cache } from "react";
import { getVerifiedClient } from "@/features/auth/models/verified-client";
import type { Access } from "./directory";

export const getDirectorySession = cache(async () => {
  const client = await getVerifiedClient();
  if (!client) return null;
  const { data, error } = await client.rpc("directory_access");
  if (error) throw new Error("Unable to verify your JetOrganizer access.");
  return data ? { client, actor: data as Access } : null;
});
