"use server";

import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { logbookLogo } from "./logbook-logo";
import { maintenancePdf, type MaintenanceDocument } from "./maintenance-pdf";
import { submitTracking, trackingMessage, validMailbox, type Recipients, type TrackingOutcome, type TrackingPreview } from "./tracking-mail";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function liveSettings() {
  const config = getSupabaseConfig();
  const secret = process.env.SUPABASE_SECRET_KEY;
  const key = process.env.SENDGRID_API_KEY;
  const from = process.env.MAINTENANCE_TRACKING_FROM;
  if (process.env.MAINTENANCE_TRACKING_ENABLED !== "true" || !config || !secret || !key || !from || !validMailbox(from)) return;
  return { url: config.url, secret, key, from };
}

export async function trackingPreview(id: string): Promise<TrackingPreview | null> {
  if (typeof id !== "string" || !uuid.test(id)) return null;
  const session = await getVerifiedSession();
  if (!session || !(await getScheduleSession())?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("maintenance_tracking_preview", { report_id: id });
  if (error || !data) return null;
  const local = !!session.profile;
  const warning = !validMailbox(data.to) || (data.cc !== null && !validMailbox(data.cc))
    ? "Check the tracking email addresses in Aircraft."
    : !local && !liveSettings() ? "Email delivery is not configured." : undefined;
  return { ...data, local, warning };
}

type Confirmation = Recipients & {
  id: string; revision: string; request: string; previous: string | null; digest: string; local: boolean;
};

export async function sendTracking(input: Confirmation): Promise<TrackingOutcome | "changed"> {
  if (!input || ![input.id, input.revision, input.request].every(v => typeof v === "string" && uuid.test(v))) return "changed";
  const session = await getVerifiedSession();
  const schedule = await getScheduleSession();
  if (!session || !schedule?.access.isAccount) return "changed";
  const current = await trackingPreview(input.id);
  if (!current || current.warning || current.local !== input.local || current.revision !== input.revision ||
      current.to !== input.to || current.cc !== input.cc || (current.history[0]?.id ?? null) !== input.previous ||
      current.history[0]?.outcome === "sending") return "changed";

  const live = current.local ? undefined : liveSettings();
  if (!current.local && !live) return "changed";
  const { data, error } = await session.client.rpc("maintenance_document", {
    report_id: input.id, print_revision: current.revision,
  });
  const book: MaintenanceDocument = data;
  if (error || !book || book.test !== current.local || book.voided || book.historical ||
      book.latest !== current.revision || book.version !== current.number) return "changed";
  const pdf = await maintenancePdf(book, await logbookLogo(schedule, book.logo));
  if (createHash("sha256").update(pdf).digest("hex") !== input.digest) return "changed";
  const message = trackingMessage(book, pdf, live?.from ?? "tracking@example.invalid", current);

  // Only the server can write live attempts. The test client is confined to the local socket.
  const ledger = live ? createClient(live.url, live.secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) : session.client;
  const reserved = await ledger.rpc("reserve_maintenance_tracking", {
    report_id: input.id, member: session.userId, request_key: input.request, revision: current.revision,
    recipient: current.to, copy_to: current.cc, previous: input.previous,
  });
  if (reserved.error || reserved.data !== true) return "changed";

  let result: TrackingOutcome;
  if (live) {
    result = await submitTracking(message, live.key);
  } else {
    try {
      const dir = join(homedir(), ".local/share/jetorganizer-web/tracking-outbox");
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await writeFile(join(dir, input.request + ".json"), JSON.stringify(message), { mode: 0o600, flag: "wx" });
      result = "simulated";
    } catch {
      result = "failed";
    }
  }
  const recorded = await ledger.rpc("finish_maintenance_tracking", { request_key: input.request, result });
  return recorded.data === true ? result : "unconfirmed";
}
