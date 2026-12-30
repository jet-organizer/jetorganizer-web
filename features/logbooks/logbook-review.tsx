import { AttachmentRow } from "@/features/crew/views/attachment-row";
import type { Receipt } from "./fuel-fields";
import { activityFields } from "@/features/users/models/pilot-activity";
import { formatRecordDate } from "@/shared/ui/record-table";
import { formatFlightDuration, impact, type Logbook, type Values } from "./logbooks";

type Field = Exclude<keyof Values, "receipts">;
const labels: Record<Field, string> = {
  member: "Pilot flying", flown: "Flight date (UTC)", ...activityFields, landing_total: "Total landings",
  out: "Out", off: "Off", on: "On", in: "In", flight_minutes: "Flight time", block_minutes: "Block time",
  distance: "Distance (NM)", apu_minutes: "APU (min)", apu_cycles: "APU cycles",
  fuel_before: "Fuel before uplift", uplift_amount: "Uplift amount", uplift_unit: "Uplift unit",
  uplift_date: "Uplift date", fuel_used: "Fuel used", fuel_correction: "Correction",
  fuel_cause: "Correction cause", engine_run: "Estimated maintenance fuel",
  fuel_off: "Fuel off", fuel_on: "Fuel on", uplift: "Fuel uplift", remark: "Remarks",
};
type Names = Record<string, string>;

export function ValuesList({ data, before, names, files = data.receipts ?? [] }: { files?: Receipt[]; data: Values; before?: Values; names: Names }) {
  function display(key: Field, v: Values) {
    const value = v[key];
    if (value == null) return "—";
    if (key === "member") return names[value] || value;
    if ((key === "block_minutes" || key === "flight_minutes") && typeof value === "number")
      return formatFlightDuration(value);
    if (key === "flown" || key === "uplift_date") return formatRecordDate(String(value));
    return typeof value === "number" ? value.toLocaleString("en-US") : value;
  }
  const removed = before?.receipts?.filter(item => !files.some(file => "id" in file && file.id === item.id)) ?? [];
  return <><dl className="divide-y divide-separator">
    {(Object.keys(labels) as Field[]).map(key => data[key] === before?.[key] ? null :
      <div className="flex justify-between gap-3 py-2" key={key}>
        <dt className="shrink-0 text-muted">{labels[key]}</dt>
        <dd className="text-right wrap-anywhere">
          {before && <span className="text-muted">{display(key, before)} → </span>}
          {display(key, data)}
        </dd>
      </div>)}
  </dl>
    {removed.map(file => <p key={file.id} className="text-muted wrap-anywhere">Receipt removed · {file.name}</p>)}
    {!!files.length && <div className="mt-2 grid gap-2"><p>Fuel receipts</p>
      {files.map((file, index) => <AttachmentRow key={"id" in file ? file.id : index} files={files} index={index} />)}
    </div>}
  </>;
}

const signed = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" }).format;
export function Review({ entry, data, names, files }: { files?: Receipt[]; entry: Logbook; data: Values | null; names: Names }) {
  const before = entry.version ? entry.details : null;
  const delta = impact(before, data);
  return <>
    <section>
      <h3 className="font-medium">{!data ? "Activity to reverse" : before ? "Proposed changes" : "Flight details"} · Fuel in {entry.unit}</h3>
      <ValuesList files={files} names={names} data={data ?? before ?? {}} before={data ? before ?? undefined : undefined} />
    </section>
    <section className="grid gap-2 rounded-xl border border-border bg-(--sidebar-background) p-4">
      <h3 className="font-medium">{data ? "Impact on posted totals" : "Reversal of posted totals"}</h3>
      {entry.version > 0 && !entry.number ? <p>Legacy activity. Aircraft totals will stay unchanged.</p> : <>
        <p>Airframe and each engine · {signed(delta.minutes)} min</p>
        <p>Landings · {signed(delta.landings)}  ·  Cycles per engine · {signed(delta.cycles)}</p>
        {entry.apu && <p>APU · {signed(delta.apu)} min · {signed(delta.apuCycles)} cycles</p>}
        <p>Fuel on board · {signed(delta.fuel)} {entry.unit}</p>
      </>}
      <p className="text-muted">{data ? "Pilot history and landing currency will reflect the confirmed flight." :
        "This removes the pilot credit and reverses the posted totals. The number and audit history stay on file. This cannot be undone."}</p>
    </section>
  </>;
}

const actions = { draft: "Draft saved", close: "Closed", request: "Correction requested", approve: "Approved",
  reject: "Rejected", void: "Voided", import: "Existing activity" };
export function History({ entry, names }: { entry: Logbook; names: Names }) {
  if (!entry.history.length) return null;
  return <section className="grid gap-2">
    <h3 className="font-medium">Version history</h3>
    {entry.history.map((h, i) => {
      const previous = entry.history[i + 1]?.data;
      return <details key={i} className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer wrap-anywhere">
          {h.version > 0 && "v" + h.version + " · "}{actions[h.action]} · {h.name || h.actor}
          <span className="mt-1 block text-xs text-muted">{new Date(h.at).toLocaleString("en-US", { timeZone: "UTC" })} UTC</span>
        </summary>
        {h.reason && <p className="mt-2 wrap-anywhere">{h.reason}</p>}
        {h.request && <ValuesList data={h.request.data} before={h.data} names={names} />}
        {h.action === "approve" && previous && <ValuesList data={h.data} before={previous} names={names} />}
        <p className="mt-3 font-medium">Recorded values</p>
        <ValuesList data={h.data} names={h.data.member && h.pilot ? { ...names, [h.data.member]: h.pilot } : names} />
      </details>;
    })}
  </section>;
}
