import "server-only";

import sharp from "sharp";
import type { getScheduleSession } from "@/features/scheduling/models/access";

// Use the reader's own Storage privileges. The document always has a text fallback.
export async function logbookLogo(session: NonNullable<Awaited<ReturnType<typeof getScheduleSession>>>,
  path?: string | null, owner = false) {
  if (!path?.startsWith(session.access.account + "/")) return;
  const bucket = owner ? "aircraft-owner-logos" : "account-logos";
  const image = await session.client.storage.from(bucket).download(path);
  if (!image.data) return;
  return sharp(await image.data.arrayBuffer(), { limitInputPixels: 25000000 })
    .rotate().resize({ width: 650, height: 150, fit: "inside" }).png().toBuffer().catch(() => undefined);
}
