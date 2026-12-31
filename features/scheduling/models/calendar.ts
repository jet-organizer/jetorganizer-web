import type { Airport } from "@/features/aircraft/models/airport";

export type Plane = {
  id: string;
  registration: string;
  type: string;
  color: string;
  owner: string;
  ownerName: string;
};
export type Access = {
  account: string;
  isAccount: boolean;
  planes: Plane[];
  crew: { id: string; name: string; owner: string | null; roles: string[]; aircraft: string[] | null }[];
};

export function crewForPlane(crew: Access["crew"], plane?: Plane) {
  if (!plane) return [];
  return crew.filter(member =>
    (!member.owner || member.owner === plane.owner) &&
    (member.aircraft === null || member.aircraft?.includes(plane.id)),
  );
}
export type FileData = { name: string; data: string };
export type Passenger = {
  email: string;
  first: string;
  middle: string;
  last: string;
  phone: string;
  birth: string;
  documents: PassengerDocument[];
};
export type Contact = Pick<Passenger, "first" | "middle" | "last" | "email">;
export type PassengerDocument = {
  type: string;
  number: string;
  issued: string;
  expires: string;
  nationality: string;
  files: FileData[];
};
export type Requirement = { type: string; description: string; vendor: string };
type Timing = { date: string; time: string; reference: string };
export type Leg = Timing & {
  from: Airport | null;
  to: Airport | null;
  passengers: Passenger[];
  requirements: Requirement[];
};
export type Flight = { trip: string; crew: string[]; pic?: string | null; sic?: string | null; legs: Leg[] };
export type Maintenance = {
  title: string;
  start: string;
  days: string;
  before: string;
  after: string;
  detail: string;
  mro: string;
  location: Airport | null;
  files: FileData[];
};
export type Payload = { kind: "Flight"; details: Flight } | { kind: "Maintenance"; details: Maintenance };
export type Target = { id: string; revision: string; plane: string };
export type Entry = Target & {
  start: string;
  end: string;
  title: string | null;
  kind: Payload["kind"];
  legs: (Timing & { from: string; to: string })[];
};
export const views = ["Day", "Week", "Month"] as const;
export type View = (typeof views)[number];

// A bookmarked filter can outlive the user's access to an owner or aircraft.
export function scheduleFilters(access: Access, params: Pick<URLSearchParams, "get">) {
  const requestedOwner = params.get("owner");
  const owner = access.isAccount && requestedOwner && access.planes.some(p => p.owner === requestedOwner)
    ? requestedOwner : "all";
  const planes = access.planes.filter(p => owner === "all" || p.owner === owner);
  const plane = planes.find(p => p.id === params.get("aircraft"))?.id ?? "all";
  return { owner, plane, planes };
}

export function scheduleQuery(date: string, view: View, owner: string, plane: string) {
  const params = new URLSearchParams({ date, view });
  if (owner !== "all") params.set("owner", owner);
  if (plane !== "all") params.set("aircraft", plane);
  return "?" + params.toString();
}

export const dateKey = (day: Date) => day.toISOString().slice(0, 10);
export const utc = (date: string) => new Date(date + "T00:00:00Z");
export function validDate(date: string) {
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(+utc(date)) && dateKey(utc(date)) === date;
}
export function shift(date: string, days: number) {
  const day = utc(date);
  day.setUTCDate(day.getUTCDate() + days);
  return dateKey(day);
}
export function move(date: string, view: View, step: number) {
  if (view !== "Month") return shift(date, view === "Week" ? 7 * step : step);
  const day = utc(date);
  day.setUTCMonth(day.getUTCMonth() + step, 1);
  return dateKey(day);
}
export function period(date: string, view: View) {
  const anchor = view === "Month" ? date.slice(0, 8) + "01" : date;
  const start = view === "Day" ? anchor : shift(anchor, -utc(anchor).getUTCDay());
  return Array.from({ length: view === "Month" ? 42 : view === "Week" ? 7 : 1 }, (_, i) => shift(start, i));
}
export function format(
  date: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" },
) {
  return utc(date).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

export type CalendarItem = {
  entry: Entry;
  // A stay belongs to the leg that brought the aircraft to that airport.
  legIndex?: number;
  category: "Departure" | "Arrival" | "Maintenance" | "Location";
  time: string;
  label: string;
  registration: string;
  summary: string;
  color: string;
};

export function itemsForDay(date: string, entries: Entry[], planes: Plane[]) {
  return entries
    .flatMap((entry): CalendarItem[] => {
      const plane = planes.find((p) => p.id === entry.plane);
      if (!plane || date < entry.start || date > entry.end) return [];
      const { registration } = plane;
      if (entry.kind === "Maintenance") {
        return [{
          entry, category: "Maintenance", time: "00:00", color: "#dc2626",
          registration, summary: entry.title || "Maintenance",
          label: [registration, plane.type, entry.title].filter(Boolean).join(" / "),
        }];
      }

      const items = entry.legs
        .flatMap((leg, legIndex): CalendarItem[] => leg.date !== date ? [] : [{
          entry, legIndex,
          category: leg.reference === "Arrival" ? "Arrival" : "Departure",
          time: leg.time,
          color: plane.color,
          registration,
          summary: leg.from + "–" + leg.to,
          label: leg.from + "–" + leg.to + " / " + registration,
        }]);
      if (items.length) return items;

      const legIndex = entry.legs.findLastIndex((leg) => leg.date < date);
      const previous = entry.legs[legIndex];
      if (!previous) return [];
      return [{
        entry, legIndex, category: "Location", time: "00:00", color: "#e6f8fe",
        registration, summary: previous.to,
        label: registration + " located at " + previous.to,
      }];
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}
export const newLeg = (date: string): Leg => ({
  from: null,
  to: null,
  date,
  time: "12:00",
  reference: "Departure",
  passengers: [],
  requirements: [],
});
export function mirror(flight: Flight): Flight {
  if (flight.trip !== "Round trip") return flight;
  const [out, back] = flight.legs;
  return { ...flight, legs: [out, { ...back, from: out.to, to: out.from }] };
}
// Allow space for the server action envelope and canonical airport metadata.
export function remainingBytes(payload: Payload) {
  return 880000 - new TextEncoder().encode(JSON.stringify(payload)).length;
}

export function payloadSizeError(payload: Payload) {
  return remainingBytes(payload) < 0
    ? "The attachments are too large for one event. Remove a file and try again."
    : null;
}
export function validate(payload: Payload) {
  if (payload.kind === "Maintenance") {
    if (!payload.details.title.trim() || !maintenanceEnd(payload.details))
      return "Enter a title, start date and work scope of at least one day.";
    if ([payload.details.before, payload.details.after].some(v => v && !/^\d+$/.test(v))) return "Check the scheduling window.";
  } else {
    const { crew, pic, sic } = payload.details;
    if ((pic && !crew.includes(pic)) || (sic && !crew.includes(sic)) || (pic && pic === sic))
      return "Select different crew members for PIC and SIC.";
    for (const [i, leg] of payload.details.legs.entries()) {
      const issue = legIssue(leg, payload.details.legs[i - 1]);
      if (issue) return `Leg ${i + 1} · ${issue}`;
    }
  }
  return null;
}

export function airportCode(airport: Airport | null) {
  return airport?.iata_code || airport?.ident || "—";
}

export function itinerarySummary(legs: Leg[]) {
  if (!legs.some(leg => leg.from || leg.to)) return "";
  return legs.map((leg,i) => {
    const from = airportCode(leg.from);
    const to = airportCode(leg.to);
    if (!i) return from + " → " + to;
    return leg.from && leg.from.id === legs[i-1].to?.id ? " → " + to : " · " + from + " → " + to;
  }).join("");
}

export function fullDaysBetween(start: string, end: string) {
  if (!validDate(start) || !validDate(end)) return 0;
  return Math.max(0, (+utc(end) - +utc(start)) / 86400000 - 1);
}

export function maintenanceEnd({ start, days }: Maintenance) {
  if (!validDate(start) || !Number.isInteger(+days) || +days < 1 || +days >= 3652059) return "";
  const end = shift(start, +days);
  return validDate(end) ? end : "";
}

export function changeTrip(flight: Flight, trip: string) {
  if (flight.trip === trip) return flight;
  const [out, back] = flight.legs;
  const legs = trip === "One way" ? [out] : [out, back ?? { ...newLeg(out.date), from: out.to }];
  return mirror({ ...flight, trip, legs });
}

export function tripWouldLoseData(current: Flight, next: Flight) {
  return current.legs.some((leg, i) => {
    const replacement = next.legs[i];
    if (replacement) return (leg.from && leg.from.id !== replacement.from?.id) ||
      (leg.to && leg.to.id !== replacement.to?.id);
    return !!(leg.from || leg.to || leg.passengers.length || leg.requirements.length ||
      leg.time !== "12:00" || leg.reference !== "Departure" || i > 1 ||
      !validDate(current.legs[0].date) || leg.date !== shift(current.legs[0].date, 2));
  });
}

export function passengerIssue(p: Passenger) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) return "Enter a valid passenger email.";
  if (p.documents?.some(d => !d.type.trim() || !d.number.trim())) return "Enter each document type and number.";
  return null;
}

export function passengersToCopy(outbound: Passenger[], current: Passenger[]) {
  const seen = new Set(current.map(p => p.email.trim().toLowerCase()));
  return outbound.filter(p => {
    const key = p.email.trim().toLowerCase();
    if (passengerIssue(p) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function timingIssue(leg: Leg, prior?: Leg) {
  if (!validDate(leg.date)) return "Select a valid date.";
  if (!/^([01]\d|2[0-3]):(00|15|30|45)$/.test(leg.time))
    return "Check the date and time. Use a 15-minute interval (00, 15, 30 or 45).";
  if (prior && validDate(prior.date) && leg.date + leg.time < prior.date + prior.time)
    return "Keep the legs in chronological order. This time is earlier than the previous leg.";
  return null;
}

export function legIssue(leg: Leg, prior?: Leg) {
  if (!leg.from || !leg.to) return "Select both airports.";
  return timingIssue(leg, prior) ||
    leg.passengers.map(passengerIssue).find(Boolean) ||
    (leg.requirements.some(r => !r.type || !r.description.trim()) ? "Complete the requirement type and description." : null);
}

export function conflictingEvents(entries: Entry[], plane: string, id: string | undefined, kind: Payload["kind"], start: string, end: string) {
  return entries.filter(e => e.id !== id && e.plane === plane && e.start <= end && e.end >= start &&
    (kind === "Maintenance" || e.kind === "Maintenance")).map(e => ({
      start: e.start, end: e.end,
      title: e.kind === "Maintenance" ? e.title || "Maintenance" : e.legs.map(l => l.from + "–" + l.to).join(", ") || "Flight",
    }));
}

export function itineraryRows(legs: Leg[]) {
  return legs.flatMap((leg, index) => {
    const rows = [{ index, start: leg.date, end: leg.date, stayDays: 0 }];
    const next = legs[index + 1];
    const stayDays = next && fullDaysBetween(leg.date, next.date);
    if (stayDays) rows.push({ index, start: shift(leg.date, 1), end: shift(next.date, -1), stayDays });
    return rows;
  });
}

export function maintenanceProgress(start: string, end: string, today: string) {
  const through = (date: string) => 1 + (+utc(date) - +utc(start)) / 86400000;
  const days = through(end);
  const day = Math.min(days, Math.max(0, through(today)));
  const label = today < start ? "Upcoming" : today > end ? "Past" : `Day ${day} of ${days}`;
  return { day, days, label };
}
