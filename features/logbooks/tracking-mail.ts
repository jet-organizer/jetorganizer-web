import type { MaintenanceDocument } from "./maintenance-pdf";

export type Recipients = { to: string; cc: string | null };
export type TrackingOutcome = "sent" | "failed" | "unconfirmed" | "simulated";
export type TrackingPreview = Recipients & {
  revision: string; number: number; local: boolean; warning?: string;
  history: (Recipients & {
    id: string; version: number; actor: string; at: string; outcome: TrackingOutcome | "sending";
  })[];
};

export function validMailbox(value: string) {
  return typeof value === "string" && value.length <= 254 && /^[^@\s,;<>\x00-\x1f]+@[^@\s,;<>\x00-\x1f]+\.[^@\s,;<>\x00-\x1f]+$/u.test(value);
}

export function trackingSubject(registration: string, folio: string) {
  return ("Maintenance Tracking – " + registration + " – " + folio).replace(/[\r\n]+/g, " ");
}

export function trackingMessage(book: MaintenanceDocument, pdf: Buffer, from: string, recipients: Recipients) {
  const { to, cc } = recipients;
  if (!validMailbox(from) || !validMailbox(to) || (cc !== null && !validMailbox(cc))) throw new Error("Invalid address");
  const filename = (book.registration + "-" + book.folio + "-v" + book.version).replace(/[^a-z0-9_-]/gi, "_") + ".pdf";
  return {
    personalizations: [{ to: [{ email: to }], ...(cc && { cc: [{ email: cc }] }) }],
    from: { email: from, name: (book.brand || "JetOrganizer").replace(/[\r\n]+/g, " ") + " Team" },
    subject: trackingSubject(book.registration, book.folio),
    content: [{ type: "text/plain", value: [
      "Hi,", "", "Please see the attached maintenance logbook entry for your records and tracking.",
      book.registration + " · " + book.folio + " · Rev. " + book.version, "", (book.brand || "JetOrganizer") + " – Maintenance Team",
    ].join("\n") }],
    attachments: [{ content: pdf.toString("base64"), type: "application/pdf", filename, disposition: "attachment" }],
  };
}

// A 202 means accepted for processing. Never retry an ambiguous network outcome automatically.
export async function submitTracking(message: Pick<ReturnType<typeof trackingMessage>, "personalizations" | "from" | "subject" | "content">, apiKey: string, send = fetch): Promise<TrackingOutcome> {
  try {
    const response = await send("https://api.sendgrid.com/v3/mail/send", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(message),
    });
    if (response.status === 202) return "sent";
    return response.status >= 400 && response.status < 500 && response.status !== 408 ? "failed" : "unconfirmed";
  } catch {
    return "unconfirmed";
  }
}
