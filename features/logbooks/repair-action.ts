"use server";

import { headers } from "next/headers";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { isLocalRequest } from "@/features/test-mode/profiles";
import { deliverMail, deliveryClient, liveSettings, uuid } from "./maintenance-mail";
import { newRepairAccess, repairDigests, trustedRepairOrigin } from "./repair-access";
import { repairBody, repairSubject, type RepairPreview, type SharedReport } from "./repair";
import { validMailbox, type TrackingOutcome } from "./tracking-mail";

export async function repairPreview(id: string): Promise<RepairPreview | null> {
  if (typeof id !== "string" || !uuid.test(id)) return null;
  const session = await getVerifiedSession();
  if (!session || !(await getScheduleSession())?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("maintenance_repair_preview", { report_id: id });
  if (error || !data) return null;
  const local = !!session.profile;
  return { ...data, local, configured: local || !!(liveSettings("repair") && trustedRepairOrigin(process.env.APP_URL)) };
}

type Confirmation = {
  id: string; revision: string; request: string; previous: string | null; local: boolean;
  vendor: string; company: string; email: string;
};
export async function sendRepair(input: Confirmation): Promise<TrackingOutcome | "changed"> {
  if (!input || ![input.id, input.vendor, input.revision, input.request].every(v => typeof v === "string" && uuid.test(v))
    || !validMailbox(input.email)) return "changed";
  const session = await getVerifiedSession();
  const preview = await repairPreview(input.id);
  const last = preview?.history[0];
  const vendor = preview?.vendors.find(v => v.id === input.vendor);
  if (!session || !preview?.configured || !vendor || input.company !== vendor.name ||
      preview.local !== input.local || preview.current?.revision !== input.revision ||
      (last?.id ?? null) !== input.previous || last?.outcome === "sending") return "changed";

  const live = preview.local ? undefined : liveSettings("repair");
  const origin = preview.local ? "http://" + (await headers()).get("host") : trustedRepairOrigin(process.env.APP_URL);
  if (!origin || (!preview.local && !live)) return "changed";
  const access = newRepairAccess(origin, preview.local);
  const client = live ? deliveryClient(live) : session.client;
  const reservation = await client.rpc("reserve_repair", {
    report_id: input.id, revision: input.revision, member: session.userId, request_key: input.request,
    vendor: vendor.id, company_name: vendor.name, email: input.email, previous: input.previous, ...access.digests,
  });
  if (reservation.error || reservation.data !== true) return "changed";

  const message = {
    personalizations: [{ to: [{ email: input.email }] }],
    from: { email: live?.from ?? "repair@example.invalid", name: "JetOrganizer Maintenance" },
    subject: repairSubject,
    content: [{ type: "text/plain", value: repairBody(preview.current.report, vendor.name, access.link, access.code) }],
    tracking_settings: { click_tracking: { enable: false, enable_text: false }, open_tracking: { enable: false } },
  };
  const result = await deliverMail("repair", input.request, message, live);
  const recorded = await client.rpc("finish_repair", { request_key: input.request, result });
  return recorded.data === true ? result : "unconfirmed";
}

// The public page supplies no actor, entry ID or destination. Only the two digests reach Postgres.
export async function readRepair(fragment: string, code: string): Promise<SharedReport | null> {
  if (typeof fragment !== "string" || typeof code !== "string" ||
      !/^(local\.)?[a-f0-9]{64}$/.test(fragment) || !/^\d{8}$/.test(code)) return null;
  const local = fragment.startsWith("local.");
  const live = local ? undefined : liveSettings("repair");
  if (local && (process.env.NODE_ENV !== "development" || !process.env.JET_TEST_USER_ID ||
      !isLocalRequest(await headers()))) return null;
  if (!local && !live) return null;
  const client = live ? deliveryClient(live) : (await import("@/features/test-mode/client")).localClient();
  const { data, error } = await client.rpc("read_repair", repairDigests(fragment.slice(-64), code));
  return error ? null : data;
}
