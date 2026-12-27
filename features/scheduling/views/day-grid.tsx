import { MapPin, Plane, PlaneLanding, PlaneTakeoff, Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { contrastingText } from "@/shared/ui/contrasting-text";
import { format, utc, type CalendarItem, type Plane as Aircraft } from "../models/calendar";
import { dailySchedule, dayPosition } from "../models/day";
import { EventTrigger } from "./event-trigger";

type Props = {
  date: string;
  planes: Aircraft[];
  items: CalendarItem[];
  pending: boolean;
  openHandler: (item: CalendarItem) => (() => void) | undefined;
};

const hours = Array.from({ length: 25 }, (_, hour) => hour);

function TimeScale({ date }: { date: string }) {
  const [now, setNow] = useState("");
  useEffect(() => {
    const update = () => setNow(new Date().toISOString().slice(0, 16));
    update();
    const timer = setInterval(update, 15000);
    return () => clearInterval(timer);
  }, []);
  const time = now.slice(11);
  const position = now.startsWith(date) ? dayPosition(time) : null;
  return (
    <div className="pointer-events-none absolute inset-0 col-start-2">
      {hours.map((hour) => (
        <div
          key={hour}
          aria-hidden="true"
          className={`absolute inset-y-0 w-px ${hour % 2 ? "bg-separator/50" : "bg-separator"}`}
          style={{ left: `${hour / 24 * 100}%` }}
        >
          {hour % 2 === 0 && (position === null || Math.abs(position - hour / 24 * 100) > 6) && (
            <span className={`absolute top-3 text-[11px] font-medium text-(--home-secondary) tabular-nums ${
              hour === 0 ? "left-2" : hour === 24 ? "right-2" : "-translate-x-1/2"
            }`}>
              {String(hour).padStart(2, "0")}:00
            </span>
          )}
        </div>
      ))}
      {position !== null && (
        <div className="absolute inset-y-0 z-10 w-px bg-red-500" style={{ left: `${position}%` }}>
          <time
            dateTime={now + "Z"}
            aria-label={`Current time ${time} UTC`}
            className="absolute top-2.5 rounded-md bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums"
            style={{ transform: position < 3 ? "none" : position > 97 ? "translateX(-100%)" : "translateX(-50%)" }}
          >
            {time}
          </time>
        </div>
      )}
    </div>
  );
}

function maintenanceProgress(date: string, item: CalendarItem) {
  const days = (end: string) => 1 + Math.round((+utc(end) - +utc(item.entry.start)) / 86400000);
  return `Day ${days(date)} of ${days(item.entry.end)}`;
}

export function DayGrid({ date, planes, items, pending, openHandler }: Props) {
  const { rows, counts } = dailySchedule(planes, items);
  const stats = [
    { label: "Aircraft", value: rows.length, Icon: Plane },
    { label: "Departures", value: counts.Departure, Icon: PlaneTakeoff },
    { label: "Arrivals", value: counts.Arrival, Icon: PlaneLanding },
    { label: "Located", value: counts.Location, Icon: MapPin },
    { label: "Maintenance", value: counts.Maintenance, Icon: Wrench },
  ];
  const viewport = useRef<HTMLDivElement>(null);
  const firstFlight = rows.flatMap((row) => row.markers).sort((a, b) => a.pin - b.pin)[0];
  const center = firstFlight ? firstFlight.left + firstFlight.width / 2 : 0;
  useEffect(() => {
    const scroller = viewport.current;
    if (!scroller) return;
    const width = scroller.scrollWidth - 128;
    scroller.scrollLeft = width * center / 100 - (scroller.clientWidth - 128) / 2;
  }, [date, center]);

  return (
    <div className="grid min-w-0 gap-3" aria-busy={pending}>
      <dl aria-label="Daily summary" className="flex flex-wrap gap-x-6 gap-y-2 px-1">
        {stats.map(({ label, value, Icon }) => (
          <div key={label} className="flex items-center gap-2">
            <dt className="flex items-center gap-1.5 text-xs text-(--home-secondary)">
              <Icon size={15} aria-hidden="true" />
              {label}
            </dt>
            <dd className="text-sm font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div
        ref={viewport}
        role="region"
        aria-label={`Aircraft schedule for ${format(date)} in UTC`}
        className="overflow-x-auto rounded-[9px] border border-border scroll-ps-32"
      >
        <div className="relative grid min-w-[992px] grid-cols-[128px_1fr] bg-surface">
          <div className="sticky left-0 z-20 flex h-10 items-center border-r border-separator bg-(--sidebar-background) px-3 text-xs font-medium text-(--home-secondary)">
            Aircraft
          </div>
          <div className="bg-(--sidebar-background)" />
          <TimeScale date={date} />
          {rows.map(({ plane, allDay, markers }) => (
            <div key={plane.id} className="col-span-full grid grid-cols-subgrid border-t border-separator">
              <div className="sticky left-0 z-20 flex items-center gap-2 border-r border-separator bg-surface px-3">
                <span className="size-2.5 shrink-0 rounded-full border border-black/10" style={{ background: plane.color }} />
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold" title={plane.registration}>{plane.registration}</div>
                  <div className="truncate text-xs text-muted" title={plane.type}>{plane.type}</div>
                </div>
              </div>
              <div className="grid min-h-20 min-w-0 content-center gap-2 py-3">
                {!markers.length && !allDay.length && (
                  <span className="sticky left-36 w-fit text-xs text-muted ms-4">No scheduled events</span>
                )}
                {allDay.map((item) => {
                  const maintenance = item.category === "Maintenance";
                  const color = maintenance ? item.color : plane.color;
                  const Icon = maintenance ? Wrench : MapPin;
                  const title = maintenance ? item.summary : `Located at ${item.summary}`;
                  const subtitle = maintenance ? maintenanceProgress(date, item) : "All day";
                  const range = maintenance ? `${format(item.entry.start)} – ${format(item.entry.end)}` : format(date);
                  return (
                    <div key={item.entry.id} className="relative mx-1.5">
                      <EventTrigger
                        pending={pending}
                        onOpen={openHandler(item)}
                        detail={`${item.label} · ${subtitle} · ${range}`}
                        className="flex h-14 w-full min-w-0 justify-start overflow-visible rounded-lg border border-border px-3 text-left text-foreground focus-visible:outline-2 focus-visible:outline-focus"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${color} 10%, var(--surface))`,
                        }}
                      >
                        <span className="sticky left-36 flex min-w-0 items-center gap-2.5">
                          <Icon aria-hidden="true" className="size-4!" />
                          <span className="grid min-w-0 gap-0.5">
                            <span className="max-w-[min(50vw,640px)] truncate text-[13px] font-semibold">{title}</span>
                            <span className="text-xs font-normal text-(--home-secondary)">{subtitle}</span>
                          </span>
                        </span>
                      </EventTrigger>
                    </div>
                  );
                })}
                {markers.length > 0 && (
                  <div className="grid auto-rows-[56px] gap-y-2">
                    {markers.map(({ item, left, pin, width, track }, index) => {
                      const Icon = item.category === "Arrival" ? PlaneLanding : PlaneTakeoff;
                      const reverse = left < pin;
                      return (
                        <div
                          key={item.entry.id + "-" + index}
                          className="relative col-start-1 min-w-0"
                          style={{ gridRow: track + 1, marginLeft: `${left}%`, width: `${width}%` }}
                        >
                          <span
                            aria-hidden="true"
                            className={`absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full border border-surface ${
                              reverse ? "right-0 translate-x-1/2" : "left-0 -translate-x-1/2"
                            }`}
                            style={{ backgroundColor: item.color }}
                          />
                          <div className={reverse ? "pr-2.5" : "pl-2.5"}>
                            <EventTrigger
                              pending={pending}
                              onOpen={openHandler(item)}
                              detail={`${item.category} · ${item.time} UTC · ${item.label} · ${format(date)}`}
                              className="relative z-10 flex h-14 w-full min-w-0 flex-col items-start justify-center gap-0.5 rounded-lg border border-black/10 px-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
                              style={{ backgroundColor: item.color, color: contrastingText(item.color) }}
                            >
                              <span className="flex w-full items-center justify-between gap-1 text-[11px] font-medium">
                                <span className="inline-flex items-center gap-1">
                                  <Icon aria-hidden="true" className="size-3.5!" />
                                  {item.category}
                                </span>
                                <span className="font-semibold tabular-nums">{item.time}</span>
                              </span>
                              <span className="max-w-full truncate text-[13px] font-semibold">{item.summary.replace("–", " → ")}</span>
                            </EventTrigger>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
