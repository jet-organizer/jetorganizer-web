import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { submitTracking, validMailbox, type TrackingOutcome } from "./tracking-mail";

export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function liveSettings(kind: "repair" | "tracking") {
  const enabled = kind === "repair" ? process.env.MAINTENANCE_REPAIR_ENABLED : process.env.MAINTENANCE_TRACKING_ENABLED;
  const config = getSupabaseConfig();
  const secret = process.env.SUPABASE_SECRET_KEY;
  const key = process.env.SENDGRID_API_KEY;
  const from = process.env.MAINTENANCE_TRACKING_FROM;
  if (enabled !== "true" || !config || !secret || !key || !from || !validMailbox(from)) return;
  return { url: config.url, secret, key, from };
}

export function deliveryClient(settings: NonNullable<ReturnType<typeof liveSettings>>) {
  return createClient(settings.url, settings.secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function deliverMail(kind: "tracking" | "repair", request: string,
  message: Parameters<typeof submitTracking>[0], live: ReturnType<typeof liveSettings>): Promise<TrackingOutcome> {
  if (live) return submitTracking(message, live.key);
  if (process.env.NODE_ENV !== "development" || !uuid.test(request)) return "failed";
  try {
    const dir = join(homedir(), ".local/share/jetorganizer-web", kind + "-outbox");
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(join(dir, request + ".json"), JSON.stringify(message), { mode: 0o600, flag: "wx" });
    return "simulated";
  } catch {
    return "failed";
  }
}
