import { useState, type ReactNode } from "react";
import type { CalendarItem, Plane } from "../models/calendar";
import { aircraftRows, type Cell } from "../models/aircraft-rows";

export type AircraftSegment = { color: string; start: string; end: string; days: number };

type Props = {
  cells: Cell[];
  month?: string;
  planes: Plane[];
  renderDate: (day: string) => ReactNode;
  renderItem: (item: CalendarItem, index: number, segment: AircraftSegment) => ReactNode;
};

export function AircraftGrid({ cells, month, planes, renderDate, renderItem }: Props) {
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();

  return Array.from({ length: cells.length / 7 }, (_, index) => {
    const week = cells.slice(index * 7, index * 7 + 7);
    const rows = aircraftRows(week, planes);
    return (
      <div
        key={week[0].day}
        className={`col-span-full grid grid-cols-subgrid border-b border-separator last:border-b-0 ${
          month ? "min-h-24" : "min-h-80"
        }`}
        style={{ gridTemplateRows: `36px repeat(${rows.length || 1}, auto) 1fr` }}
      >
        {week.map(({ day }, column) => (
          <div
            key={day}
            className={`group border-s border-separator p-1 ${
              month && day.slice(0, 7) !== month ? "bg-(--sidebar-background) text-muted" : ""
            }`}
            style={{ gridColumn: column + 2, gridRow: "1 / -1" }}
          >
            {renderDate(day)}
          </div>
        ))}
        {rows.map(({ plane, bars }, row) => (
          <div
            key={plane.id}
            className="pointer-events-none col-span-full grid grid-cols-subgrid pb-1"
            style={{ gridRow: row + 2 }}
          >
            <div className={`pointer-events-auto sticky left-0 z-10 flex items-center gap-1.5 bg-surface px-2 font-semibold ${
              month ? "min-h-7 text-[11px]" : "min-h-9 text-xs"
            }`}>
              <span className="size-2 shrink-0 rounded-full border border-black/10" style={{ background: plane.color }} />
              <span className="truncate" title={plane.registration}>{plane.registration}</span>
            </div>
            <div className="col-span-7 grid grid-flow-row-dense grid-cols-subgrid gap-y-1">
              {bars.map(({ entry, start, end, segments }) => {
                const { id } = entry;
                return (
                  <div
                    key={id}
                    className={[
                      "pointer-events-auto relative grid grid-cols-subgrid overflow-hidden outline-1 -outline-offset-1 outline-black/10",
                      entry.start >= week[0].day ? "ms-1 rounded-s-md" : "",
                      entry.end <= week[6].day ? "me-1 rounded-e-md" : "",
                      (hovered ?? focused) === id ? "ring-2 ring-focus ring-offset-1 ring-offset-surface" : "",
                    ].join(" ")}
                    style={{ gridColumn: `${start + 1} / ${end + 2}` }}
                    onMouseEnter={() => setHovered(id)}
                    onMouseLeave={() => setHovered(undefined)}
                    onFocus={() => setFocused(id)}
                    onBlur={() => setFocused(undefined)}
                  >
                    {segments.map((segment) => (
                      <div
                        key={segment.start}
                        className="grid min-w-0"
                        style={{ gridColumn: `span ${segment.end - segment.start + 1}` }}
                      >
                        {segment.items.map((item, i) => renderItem(item, i, {
                          color: plane.color,
                          start: week[segment.start].day,
                          end: week[segment.end].day,
                          days: segment.end - segment.start + 1,
                        }))}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  });
}
