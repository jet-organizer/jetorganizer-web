import type { CalendarItem, Plane } from "./calendar";

export function dayPosition(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return ((hours * 60 + minutes) / 1440) * 100;
}

// The label has a fixed visual width. Only the pin represents a time.
const labelWidth = 18;
export function flightMarkers(flights: CalendarItem[]) {
  const tracks: { left: number; right: number }[][] = [];
  return flights.map((item) => {
    const pin = dayPosition(item.time);
    const left = pin + labelWidth <= 100 ? pin : pin - labelWidth;
    const right = left + labelWidth;
    let track = tracks.findIndex((labels) =>
      labels.every((label) => right + 1 <= label.left || left >= label.right + 1),
    );
    if (track === -1) track = tracks.push([]) - 1;
    tracks[track].push({ left, right });
    return { item, pin, left, width: labelWidth, track };
  });
}

export function dailySchedule(planes: Plane[], items: CalendarItem[]) {
  const counts = { Departure: 0, Arrival: 0, Location: 0, Maintenance: 0 };
  const byPlane = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const group = byPlane.get(item.entry.plane) ?? [];
    group.push(item);
    byPlane.set(item.entry.plane, group);
  }
  const rows = planes.map((plane) => {
    const allDay: CalendarItem[] = [];
    const flights: CalendarItem[] = [];
    for (const item of byPlane.get(plane.id) ?? []) {
      counts[item.category]++;
      if (item.category === "Location" || item.category === "Maintenance") allDay.push(item);
      else flights.push(item);
    }
    return { plane, allDay, markers: flightMarkers(flights) };
  });
  return { rows, counts };
}
