import { formatRecordDate } from "@/shared/ui/record-table";
import type { DeferredItem } from "./signoff";

export function DeferralSummary({ item }: { item: DeferredItem }) {
  return <section className="grid gap-3 rounded-[9px] border border-border p-3">
    <div>
      <h3 className="font-medium">DMI · Category {item.category}</h3>
      <p className="text-xs text-muted">{item.pilot} · Deferred {formatRecordDate(item.date)}</p>
    </div>
    <p className="whitespace-pre-wrap">{item.detail}</p>
    <dl className="grid gap-3 sm:grid-cols-3">
      {[
        ["MEL reference", item.mel], ["Transfer number", item.transfer], ["Due (UTC)", formatRecordDate(item.due)],
      ].map(([label, value]) => <div key={label}>
        <dt className="text-xs text-muted">{label}</dt>
        <dd>{value}</dd>
      </div>)}
    </dl>
  </section>;
}
