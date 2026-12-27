"use client";

import { Button, Spinner } from "@heroui/react";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Plane, PlaneLanding, PlaneTakeoff, Plus, UserRound, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { contrastingText } from "@/shared/ui/contrasting-text";
import { FormSelect } from "@/shared/ui/form-fields";
import { openEvent } from "../models/actions";
import {
  format,
  itemsForDay,
  move,
  period,
  views,
  type Access,
  type Entry,
  type Payload,
  type Target,
  type View,
} from "../models/calendar";
import { EventDialog } from "./event-dialog";

const eventIcons = { Departure: PlaneTakeoff, Arrival: PlaneLanding, Maintenance: Wrench, Location: MapPin };

type Props = { access: Access; entries: Entry[]; today: string; date: string; view: View; preview?: boolean };

export function Schedule({ access, entries, today, date, view, preview = false }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [owner, setOwner] = useState("all");
  const [plane, setPlane] = useState("all");
  const [editor, setEditor] = useState<{ date: string; event?: Target & Payload } | null>(null);
  const [error, setError] = useState("");
  const days = period(date, view);
  const includesToday = view === "Month" ? date.slice(0, 7) === today.slice(0, 7) : days.includes(today);
  const planes = access.planes.filter((p) => owner === "all" || p.owner === owner);
  const visible = planes.filter((p) => plane === "all" || plane === p.id);
  const cells = days.map((day) => ({ day, items: itemsForDay(day, entries, visible) }));
  const title =
    view === "Month"
      ? format(date, { month: "long", year: "numeric" })
      : view === "Week"
        ? format(days[0], { month: "short", day: "numeric" }) + " – " + format(days[6])
        : format(date);
  function show(next: string, mode = view) {
    if (mode !== view)
      document.cookie = "schedule-view=" + mode + "; Max-Age=31536000; Path=/app/scheduling; SameSite=Lax";
    startTransition(() => router.replace("/app/scheduling?date=" + next + "&view=" + mode, { scroll: false }));
  }
  function open(entry: Entry) {
    setError("");
    startTransition(async () => {
      try {
        const event = await openEvent(entry.id);
        if (event) {
          setEditor({ event, date: entry.start });
          return;
        }
      } catch {}
      setError("This event is no longer available. Reload the calendar.");
    });
  }
  return (
    <section aria-labelledby="schedule-heading" className="flex min-h-full flex-col gap-5 p-[clamp(16px,2vw,32px)] text-foreground">
      <header className="flex items-center justify-between gap-2">
        <h1 className="flex items-center gap-2.5 text-xl font-medium tracking-[-0.01em]" id="schedule-heading">
          <CalendarDays size={19} className="text-(--home-secondary)" />
          Scheduling
        </h1>
        {preview ? (
          <span className="text-sm text-muted">Sample · Read only</span>
        ) : (
          <Button
            size="sm"
            className="rounded-lg"
            isDisabled={!visible.length || pending}
            onPress={() => setEditor({ date: includesToday ? today : date })}
          >
            <Plus size={16} />
            Add event
          </Button>
        )}
      </header>
      <div className="flex flex-wrap items-end gap-3">
        {access.isAccount && (
          <div className="w-full sm:w-60">
            <FormSelect
              label="Aircraft owner"
              icon={UserRound}
              value={owner}
              options={["all", ...new Set(access.planes.map((p) => p.owner))]}
              optionLabels={{
                all: "All owners",
                ...Object.fromEntries(access.planes.map((p) => [p.owner, p.ownerName])),
              }}
              onChange={(key) => {
                setOwner(String(key));
                setPlane("all");
              }}
            />
          </div>
        )}
        <div className="w-full sm:w-56">
          <FormSelect
            label="Aircraft"
            icon={Plane}
            value={plane}
            options={["all", ...planes.map((p) => p.id)]}
            optionLabels={{
              all: "All aircraft",
              ...Object.fromEntries(planes.map((p) => [p.id, p.registration])),
            }}
            onChange={(key) => setPlane(String(key))}
          />
        </div>
        <span className="mb-2 ms-auto text-xs text-muted">All times in UTC</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="outline" size="sm" className="me-2 rounded-lg" onPress={() => show(today)}>
            Today
          </Button>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label={"Previous " + view.toLowerCase()}
            onPress={() => show(move(date, view, -1))}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label={"Next " + view.toLowerCase()}
            onPress={() => show(move(date, view, 1))}
          >
            <ChevronRight size={16} />
          </Button>
          <h2 className="ms-1 font-medium" aria-live="polite">
            {title}
          </h2>
          {pending && <Spinner size="sm" aria-label="Loading" />}
        </div>
        <div
          role="group"
          aria-label="Calendar view"
          className="flex gap-1 rounded-[9px] border border-border p-0.5"
        >
          {views.map((mode) => (
            <Button
              key={mode}
              variant={view === mode ? "secondary" : "ghost"}
              size="sm"
              className="rounded-md"
              aria-pressed={mode === view}
              onPress={() => show(date, mode)}
            >
              {mode}
            </Button>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {!cells.some((c) => c.items.length > 0) && (
        <p role="status" className="text-sm text-muted">
          {!access.planes.length ? "No aircraft are available for scheduling." : "No events in this period."}
        </p>
      )}
      <div className="overflow-x-auto rounded-[9px] border border-border" aria-busy={pending}>
        <div className={view === "Day" ? "grid grid-cols-1" : "grid min-w-[760px] grid-cols-7"}>
          {days.slice(0, 7).map((day) => (
            <div
              key={day}
              className="border-b border-separator bg-(--sidebar-background) py-2 text-center text-xs font-medium text-(--home-secondary)"
            >
              {format(day, { weekday: "short" })}
            </div>
          ))}
          {cells.map(({ day, items }, index) => (
            <div
              key={day}
              className={[
                "group min-w-0 p-1.5",
                view === "Month" ? "min-h-24" : "min-h-80",
                index >= 7 ? "border-t border-separator" : "",
                index % 7 ? "border-s border-separator" : "",
                view === "Month" && day.slice(0, 7) !== date.slice(0, 7)
                  ? "bg-(--sidebar-background) text-muted"
                  : "",
              ].join(" ")}
            >
              <div className="mb-1 flex items-center justify-between">
                <Button
                  variant={day === today ? "primary" : "ghost"}
                  size="sm"
                  aria-label={format(day)}
                  className="h-7 min-w-7 px-1 text-xs"
                  onPress={() => show(day, "Day")}
                >
                  {format(day, view === "Month" ? { day: "numeric" } : { month: "short", day: "numeric" })}
                </Button>
                {!preview && visible.length > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    aria-label={"Add event on " + format(day)}
                    className="size-6 text-muted md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                    onPress={() => setEditor({ date: day })}
                  >
                    <Plus size={14} />
                  </Button>
                )}
              </div>
              <div className="grid gap-1">
                {items.map(({ entry, color, time, label, category }, i) => {
                  const Icon = eventIcons[category];
                  const locked = preview || (entry.kind === "Maintenance" && !access.isAccount);
                  return (
                    <Button
                      key={entry.id + i}
                      size="sm"
                      variant="ghost"
                      isDisabled={locked || pending}
                      onPress={() => open(entry)}
                      aria-label={category + " · " + time + " UTC · " + label}
                      className="h-auto w-full min-w-0 flex-wrap justify-start gap-x-1.5 gap-y-0 rounded-md border border-black/10 px-1.5 py-1 text-left text-xs leading-4 whitespace-normal enabled:hover:brightness-95 disabled:opacity-100"
                      style={{ backgroundColor: color, color: contrastingText(color) }}
                    >
                      <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                        <Icon aria-hidden="true" size={14} />
                        {time}
                      </span>
                      <span className="wrap-anywhere">{label}</span>
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      {!preview && editor && (
        <EventDialog
          access={{ ...access, planes }}
          initial={editor.event}
          date={editor.date}
          preferred={visible.length === 1 ? visible[0].id : ""}
          close={() => setEditor(null)}
        />
      )}
    </section>
  );
}
