import { createHash, randomBytes, randomInt } from "node:crypto";

export function repairDigests(token: string, code: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest("hex");
  return { link_digest: digest(token), proof_digest: digest(token + ":" + code) };
}

export function newRepairAccess(origin: string, local: boolean) {
  const token = randomBytes(32).toString("hex");
  const code = String(randomInt(100_000_000)).padStart(8, "0");
  const link = origin + "/repair#" + (local ? "local." : "") + token;
  return { link, code, digests: repairDigests(token, code) };
}

export function trustedRepairOrigin(value?: string) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.origin;
  } catch {
    return;
  }
}
