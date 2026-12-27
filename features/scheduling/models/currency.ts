import type { Flight } from "./calendar";
import type { CountKey } from "../../users/models/pilot-activity";

export type Seat = "pic" | "sic";
export type Metric = CountKey | "total";
type Counts = Record<Metric, number>;
export type CurrencyReport = { type: string; configured: false } | {
  type: string;
  configured: true;
  window: number;
  requireSic: boolean;
  minimums: Partial<Record<Metric, number | null>>;
  checks: { pilot: string; day: string; history: boolean; counts: Counts }[];
};

export function assignPosition(flight: Flight, seat: Seat, id: string | null): Flight {
  if (id && id === flight[seat === "pic" ? "sic" : "pic"]) return flight;
  const crew = flight.crew.filter(member => member !== flight[seat]);
  if (id && !crew.includes(id)) crew.push(id);
  return { ...flight, [seat]: id, crew };
}

export function currencyStatus(report: CurrencyReport, seat: Seat, pilot: string, day: string, passengers: boolean) {
  const required = passengers && (seat === "pic" || (report.configured && report.requireSic));
  const check = report.configured && report.checks.find(row => row.day === day && row.pilot === pilot);
  const metrics = report.configured && check ? (Object.keys(report.minimums) as Metric[]).flatMap(key => {
    const minimum = report.minimums[key];
    return minimum == null ? [] : [{ key, minimum, count: check.counts[key] }];
  }) : [];
  const status = !report.configured || !metrics.length ? "Minimums unavailable"
    : !metrics.some(m => m.minimum > 0) ? "No minimum required"
    : !check || !check.history ? "No prior activity"
    : metrics.some(m => m.count < m.minimum) ? "Below minimum" : "Current";
  const warning = passengers && ((seat === "sic" && !report.configured) ||
    (required && status !== "Current" && status !== "No minimum required"));
  return { status, metrics, required, warning };
}
