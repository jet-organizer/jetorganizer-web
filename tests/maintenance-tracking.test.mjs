import assert from "node:assert/strict";
import { test } from "node:test";
import { maintenancePdf } from "../features/logbooks/maintenance-pdf.ts";
import { submitTracking, trackingMessage } from "../features/logbooks/tracking-mail.ts";

const book = {
  registration: "QA-46", folio: "MNT-00046", version: 3, brand: "Test operator", aircraftType: "AT45",
  published: "2026-12-29T01:02:03Z", date: "2026-12-28", station: "KOPF", reporter: "Test",
  actions: [{ kind: "report", version: 1, detail: "Test only", files: ["private.pdf"] }],
};
const to = "tracking@example.invalid", cc = "copy@example.invalid", from = "sender@example.invalid";

test("Tracking renders the exact preview and attaches only the technical logbook", async () => {
  const preview = await maintenancePdf(book);
  const message = trackingMessage(book, await maintenancePdf(book), from, { to, cc });
  assert.deepEqual(message.personalizations, [{ to: [{ email: to }], cc: [{ email: cc }] }]);
  assert.equal(message.subject, "Maintenance Tracking – QA-46 – MNT-00046");
  assert.equal(message.attachments.length, 1);
  assert.equal(message.attachments[0].filename, "QA-46-MNT-00046-v3.pdf");
  assert.deepEqual(Buffer.from(message.attachments[0].content, "base64"), preview);
  assert.notDeepEqual(await maintenancePdf({ ...book, version: 4 }), preview);
});

test("No hidden copies or address lists in a single mailbox", () => {
  const pdf = Buffer.from("test");
  assert.deepEqual(trackingMessage(book, pdf, from, { to, cc: null }).personalizations, [{ to: [{ email: to }] }]);
  for (const address of ["", "missing", "not@@example.invalid", to + ", " + cc, to + "\r\nBCC: " + cc]) {
    assert.throws(() => trackingMessage(book, pdf, from, { to: address, cc: null }));
    assert.throws(() => trackingMessage(book, pdf, from, { to, cc: address }));
  }
});

test("SendGrid acceptance, rejection and ambiguous results make one request each", async () => {
  const message = trackingMessage(book, Buffer.from("test"), from, { to, cc: null });
  for (const [code, expected] of [[202, "sent"], [400, "failed"], [429, "failed"], [408, "unconfirmed"],
    [500, "unconfirmed"], [null, "unconfirmed"]]) {
    const calls = [];
    const result = await submitTracking(message, "test", async (url, init) => {
      calls.push([url, init]);
      if (!code) throw new Error("Timeout");
      return new Response(null, { status: code });
    });
    assert.equal(calls.length, 1);
    const [url, init] = calls[0];
    assert.equal(url, "https://api.sendgrid.com/v3/mail/send");
    assert.equal(init.redirect, "error");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), message);
    assert.equal(result, expected);
  }
});
