"use client";

import { Button, FieldError, Form, Input, Label, TextField } from "@heroui/react";
import { Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { readRepair } from "./repair-action";
import type { SharedReport } from "./repair";

export function RepairReport() {
  const [report, setReport] = useState<SharedReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    function clear() { setReport(undefined); setError(false); }
    window.addEventListener("hashchange", clear);
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("hashchange", clear);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  return <section className="w-full max-w-md space-y-5 rounded-[13px] border border-border bg-surface p-6 wrap-anywhere">
    <div className="flex items-center gap-2 text-sm font-medium"><Wrench aria-hidden size={16} />JetOrganizer</div>
    <h1 className="text-xl font-medium">{report ? "Maintenance discrepancy" : "Access repair request"}</h1>
    {!report ? <Form className="grid gap-4" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const fragment = window.location.hash.slice(1);
      const code = String(new FormData(event.currentTarget).get("code") ?? "");
      setBusy(true);
      setError(false);
      const data = await readRepair(fragment, code).catch(() => null);
      if (window.location.hash.slice(1) === fragment) {
        if (data) setReport(data);
        else setError(true);
      }
      setBusy(false);
    }}>
      <TextField name="code" isRequired aria-label="Access code" pattern="[0-9]{8}" minLength={8} maxLength={8}
        onChange={() => setError(false)}>
        <Label>Access code</Label>
        <Input autoComplete="one-time-code" inputMode="numeric" placeholder="8-digit code" className="w-full border border-border bg-field" />
        <FieldError>Enter the 8-digit code from your email.</FieldError>
      </TextField>
      {error && <p role="alert" className="text-sm text-danger">Invalid code or unavailable link. Check the latest repair email.</p>}
      <Button type="submit" isPending={busy}>View discrepancy</Button>
    </Form> : <>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        {Object.entries({ Aircraft: report.registration, Folio: report.folio,
          "Date reported": new Date(report.date).toLocaleDateString("en-US", { timeZone: "UTC" }),
          Station: report.station, ATA: report.ata }).map(([label, value]) =>
          <div key={label}><dt className="text-xs text-muted">{label}</dt><dd>{value || "—"}</dd></div>)}
      </dl>
      <p className="border-t border-separator pt-4 text-sm whitespace-pre-wrap">{report.detail}</p>
      <p className="text-xs text-muted">Read-only · For the intended recipient only</p>
    </>}
  </section>;
}
