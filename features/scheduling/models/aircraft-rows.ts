import type { CalendarItem, Plane } from "./calendar";

export type Cell = { day: string; items: CalendarItem[] };
type Segment = { start: number; end: number; items: CalendarItem[] };
type Bar = { entry: CalendarItem["entry"]; start: number; end: number; segments: Segment[] };

export function aircraftRows(week: Cell[], planes: Plane[]) {
  const rows = new Map<string, Map<string, Bar>>();
  week.forEach(({ items }, day) => {
    for (const item of items) {
      const { plane, id } = item.entry;
      const bars = rows.get(plane) ?? new Map<string, Bar>();
      rows.set(plane, bars);
      let bar = bars.get(id);
      if (!bar) {
        bar = { entry: item.entry, start: day, end: day, segments: [] };
        bars.set(id, bar);
      }
      bar.end = day;
      const last = bar.segments.at(-1);
      if (last?.start === day) {
        // Keep all legs on this date in chronological order inside the same bar.
        last.items.push(item);
      } else if (
        last && last.end === day - 1 && item.category === last.items[0].category &&
        (item.category === "Maintenance" || item.category === "Location") &&
        item.summary === last.items[0].summary
      ) {
        last.end = day;
      } else {
        bar.segments.push({ start: day, end: day, items: [item] });
      }
    }
  });

  return planes.flatMap((plane) => {
    const bars = rows.get(plane.id);
    return bars ? [{ plane, bars: [...bars.values()] }] : [];
  });
}
