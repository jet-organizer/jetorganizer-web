import "server-only";

import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";
import { isLocalRequest, isTestAdmin, isTestProfile, isTestUser, profileCookie } from "@/features/test-mode/profiles";
import { getVerifiedUserId } from "./session";

// Resolve the actor once per request, including on every server action.
export const getVerifiedSession = cache(async () => {
  if (!getSupabaseConfig()) return null;
  const client = await createSupabaseClient();
  const userId = await getVerifiedUserId(client);
  if (!userId) return null;

  if (process.env.NODE_ENV === "development" &&
      isTestUser(process.env.NODE_ENV, process.env.JET_TEST_USER_ID, userId)) {
    // Reject ambiguous requests instead of forwarding test actions to the hosted database.
    if (!isLocalRequest(await headers())) notFound();
    const { data, error } = await client.rpc("directory_access");
    if (error || !isTestAdmin(data, userId)) notFound();
    const selected = (await cookies()).get(profileCookie)?.value;
    const { createTestSession } = await import("@/features/test-mode/client");
    return createTestSession(isTestProfile(selected) ? selected : "admin");
  }
  return { client, userId, profile: null };
});

export const getVerifiedClient = cache(async () => (await getVerifiedSession())?.client ?? null);
