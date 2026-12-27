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
  crew: { id: string; name: string; owner: string | null; roles: string[] }[];
};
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
export type Flight = { trip: string; crew: string[]; legs: Leg[] };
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
        .filter((leg) => leg.date === date)
        .map((leg): CalendarItem => ({
          entry,
          category: leg.reference === "Arrival" ? "Arrival" : "Departure",
          time: leg.time,
          color: plane.color,
          registration,
          summary: leg.from + "–" + leg.to,
          label: leg.from + "–" + leg.to + " / " + registration,
        }));
      if (items.length) return items;

      const previous = entry.legs.filter((leg) => leg.date < date).at(-1);
      if (!previous) return [];
      return [{
        entry, category: "Location", time: "00:00", color: "#e6f8fe",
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
export function payloadSizeError(payload: Payload) {
  return new TextEncoder().encode(JSON.stringify(payload)).length > 880000
    ? "The attachments are too large for one event. Remove a file and try again."
    : null;
}
export function validate(payload: Payload) {
  if (payload.kind === "Maintenance") {
    const { start, title, days } = payload.details;
    if (!title.trim() || !validDate(start) || !Number.isInteger(+days) || +days < 1)
      return "Enter a title, start date and work scope of at least one day.";
  } else {
    let prior = "";
    for (const [i, leg] of payload.details.legs.entries()) {
      if (!leg.from || !leg.to) return "Select both airports for leg " + (i + 1) + ".";
      if (!validDate(leg.date) || !/^([01]\d|2[0-3]):(00|15|30|45)$/.test(leg.time))
        return "Check the date and time for leg " + (i + 1) + ".";
      if (leg.date + leg.time < prior) return "Enter the legs in chronological order.";
      prior = leg.date + leg.time;
      if (leg.requirements.some((r) => !r.type || !r.description.trim()))
        return "Complete the type and description for each requirement.";
      if (leg.passengers.some((p) => !p.email.trim())) return "Enter an email for each passenger.";
    }
  }
  return null;
}
