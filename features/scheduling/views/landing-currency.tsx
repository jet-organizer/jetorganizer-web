import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { activityFields } from "@/features/users/models/pilot-activity";
import { checkLandingCurrency } from "../models/actions";
import { format, validDate, type Access, type Flight } from "../models/calendar";
import { currencyStatus, type CurrencyReport } from "../models/currency";

const labels = { ...activityFields, total: "Landings" };
const seats = ["pic", "sic"] as const;

export function LandingCurrency({ flight, plane, crew, preview }: {
  flight: Flight; plane: string; crew: Access["crew"]; preview: boolean;
}) {
  const roles = seats.flatMap(seat => {
    const id = flight[seat];
    if (!id) return [];
    const pilot = crew.find(c => c.id === id && c.aircraft?.includes(plane));
    return [{ seat, id, name: pilot?.name, eligible: !!pilot }];
  });
  const passengers = flight.legs.some(leg => leg.passengers.length);
  const days = [...new Set(flight.legs.map(leg => leg.date).filter(validDate))];
  const ids = roles.filter(r => r.eligible).map(r => r.id);
  const query = !preview && plane && ids.length && days.length ? JSON.stringify({ plane, ids, days }) : "";
  const [result, setResult] = useState<{ query: string; report: CurrencyReport | null }>();
  useEffect(() => {
    if (!query) return;
    let active = true;
    const timer = setTimeout(async () => {
      const args = JSON.parse(query);
      const report = await checkLandingCurrency(args.plane, args.ids, args.days).catch(() => null);
      if (active) setResult({ query, report });
    }, 150);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);
  if (!plane || (!roles.length && !passengers)) return null;
  const report = result?.query === query ? result.report : undefined;
  return (
    <section aria-label="Landing currency" className="grid min-w-0 gap-2 rounded-[10px] border border-border p-3 text-xs" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="text-sm font-medium">Landing currency{report && " · " + report.type}</h4>
        {report?.configured && <span className="text-muted">Previous {report.window} days · UTC</span>}
      </div>
      {passengers && !flight.pic && <p>Passenger flight · Assign a PIC to check landing currency.</p>}
      {roles.some(r => !r.eligible) && <p>Currency unavailable for an existing pilot outside the current aircraft roster.</p>}
      {preview && <p>Activity history is unavailable in preview.</p>}
      {!!query && report === undefined && <p>Checking pilot activity…</p>}
      {report === null && <p>Unable to verify landing currency. Reopen the flight to try again.</p>}
      {report && (
        <>
          <p className="text-muted">{report.configured
            ? "Passenger legs require " + (report.requireSic ? "PIC and SIC" : "PIC") + " currency. Counts show recorded activity / minimum."
            : "Landing controls have not been configured for this account."} Saving is allowed.</p>
          {flight.legs.map((leg, i) => (
            <div key={i} className="grid gap-1.5 border-t border-separator pt-2">
              <p className="font-medium">Leg {i + 1} · {validDate(leg.date) ? format(leg.date) : "Choose a date"} · {leg.passengers.length ? "With passengers" : "No passengers"}</p>
              {validDate(leg.date) && roles.filter(r => r.eligible).map(({ seat, id, name }) => {
                const { status, metrics, warning } = currencyStatus(report, seat, id, leg.date, !!leg.passengers.length);
                return (
                  <div key={seat} className={warning ? "rounded-md bg-warning/10 p-2" : ""}>
                    <div className="flex flex-wrap items-center gap-1 font-medium">
                      {warning && <TriangleAlert aria-label="Currency warning" size={14} />}
                      {seat.toUpperCase()} · {name} · {status}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-(--home-secondary) tabular-nums">
                      {metrics.map(({ key, count, minimum }) => (
                        <span key={key} className={count < minimum ? "font-semibold" : ""}>{labels[key]} {count}/{minimum}</span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
