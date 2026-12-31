"use client";

import { Button, Spinner } from "@heroui/react";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Plane, PlaneLanding, PlaneTakeoff, Plus, UserRound, Wrench } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { contrastingText } from "@/shared/ui/contrasting-text";
import { FormSelect } from "@/shared/ui/form-fields";
import { openEvent } from "../models/actions";
import {
  format,
  itemsForDay,
  move,
  period,
  scheduleFilters,
  scheduleQuery,
  views,
  type Access,
  type CalendarItem,
  type Entry,
  type Payload,
  type Target,
  type View,
} from "../models/calendar";
import { sampleEvent } from "../models/preview";
import { AircraftGrid, type AircraftSegment } from "./aircraft-grid";
import { DayGrid } from "./day-grid";
import { EventTrigger } from "./event-trigger";
import { EventDetails, type SelectedEvent } from "./event-details";
import { EventDialog } from "./event-dialog";

const eventIcons = { Departure: PlaneTakeoff, Arrival: PlaneLanding, Maintenance: Wrench, Location: MapPin };

function EventCard({ item, onOpen, pending, segment }: {
  segment: AircraftSegment;
  item: CalendarItem;
  onOpen: (trigger: HTMLElement) => void;
  pending: boolean;
}) {
  const { category, color, entry, label, summary, time } = item;
  const Icon = eventIcons[category];
  const flight = category === "Departure" || category === "Arrival";
  const description = flight
    ? [category, time + " UTC", label].join(" · ")
    : [category, label, category === "Maintenance" ? format(entry.start) + " – " + format(entry.end) : null]
        .filter(Boolean).join(" · ");
  const stay = category === "Location";
  const detail = category !== "Maintenance"
    ? description + " · " + format(segment.start) + (segment.days > 1 ? " – " + format(segment.end) : "")
    : description;
  return (
    <EventTrigger
      detail={detail}
      pending={pending}
      onOpen={onOpen}
      className="flex h-auto min-h-7 w-full min-w-0 flex-wrap items-center justify-center gap-x-1 gap-y-0 rounded-none px-1 py-1 text-[11px] leading-[14px] font-medium tracking-tight focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current"
      style={stay
        ? { backgroundColor: `color-mix(in srgb, ${segment.color} 17%, var(--surface))`, color: "var(--foreground)" }
        : { backgroundColor: color, color: contrastingText(color) }}
    >
      <span className="inline-flex shrink-0 items-center gap-0.5 tabular-nums">
        <Icon aria-hidden="true" className="size-[11px]!" />
        {flight && time}
      </span>
      <span className={category === "Maintenance" ? "min-w-0 flex-1 truncate" : "max-w-full truncate"}>
        {summary}
        {stay && segment.days > 1 && ` · ${segment.days} days`}
      </span>
    </EventTrigger>
  );
}

type Props = { access: Access; entries: Entry[]; today: string; date: string; view: View; preview?: boolean };

function rememberView(mode: View) {
  document.cookie = "schedule-view=" + mode + "; Max-Age=31536000; Path=/app/scheduling; SameSite=Lax";
}

export function Schedule({ access, entries, today, date, view, preview = false }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { owner, plane, planes } = scheduleFilters(access, useSearchParams());
  const [editor, setEditor] = useState<{ date: string; event?: Target & Payload; leg?: number } | null>(null);
  const [selection, setSelection] = useState<SelectedEvent>();
  const trigger = useRef<HTMLElement | null>(null);
  const days = period(date, view);
  const includesToday = view === "Month" ? date.slice(0, 7) === today.slice(0, 7) : days.includes(today);
  const visible = planes.filter((p) => plane === "all" || plane === p.id);
  const selectedAircraft = visible.find(p => p.id === selection?.item.entry.plane);
  const cells = days.map((day) => ({ day, items: itemsForDay(day, entries, visible) }));
  const title =
    view === "Month"
      ? format(date, { month: "long", year: "numeric" })
      : view === "Week"
        ? format(days[0], { month: "short", day: "numeric" }) + " – " + format(days[6])
        : format(date, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  function show(next: string, mode = view) {
    setSelection(undefined);
    if (mode !== view) rememberView(mode);
    startTransition(() => router.replace(scheduleQuery(next, mode, owner, plane), { scroll: false }));
  }
  function filter(nextOwner: string, nextPlane: string) {
    setSelection(undefined);
    // Filters only narrow the loaded fleet. Keep them on this history entry.
    window.history.replaceState(null, "", scheduleQuery(date, view, nextOwner, nextPlane));
  }
  function closeDetails() {
    setSelection(undefined);
    trigger.current?.focus({ preventScroll: true });
  }
  function openHandler(item: CalendarItem) {
    return async (button: HTMLElement) => {
      trigger.current = button;
      const { entry } = item;
      const request: SelectedEvent = { item };
      const summaryOnly = entry.kind === "Maintenance" && !access.isAccount;
      if (summaryOnly) return setSelection(request);
      if (preview) return setSelection({ item, event: sampleEvent(entry) });
      if (selection?.event?.id === entry.id && selection.event.revision === entry.revision)
        return setSelection({ item, event: selection.event });
      setSelection(request);
      const event = await openEvent(entry.id).catch(() => null);
      // A slower response must never replace another event or reopen a dismissed panel.
      setSelection(current => current !== request ? current :
        event && event.id === entry.id && event.revision === entry.revision && event.plane === entry.plane && event.kind === entry.kind
          ? { item, event }
          : { item, failed: true });
    };
  }
  function renderDate(day: string) {
    return (
      <div className="mb-0.5 flex items-center justify-between">
        <Button
          variant={day === today ? "primary" : "ghost"}
          size="sm"
          aria-label={format(day)}
          className="h-7 min-w-7 px-1 text-xs"
          onPress={() => show(day, "Day")}
        >
          {format(day, view === "Month" ? { day: "numeric" } : { month: "short", day: "numeric" })}
        </Button>
        {visible.length > 0 && (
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
    );
  }
  function renderItem(item: CalendarItem, index: number, segment: AircraftSegment) {
    return (
      <EventCard
        key={item.entry.id + "-" + index}
        item={item}
        segment={segment}
        pending={pending}
        onOpen={openHandler(item)}
      />
    );
  }
  return (
    <div className="relative flex h-full min-w-0" onKeyDown={e => {
      if (e.key === "Escape" && selection && !editor && !e.defaultPrevented && e.currentTarget.contains(e.target as Node))
        closeDetails();
    }}>
      <section
        aria-labelledby="schedule-heading"
        className="flex min-w-0 flex-1 flex-col gap-5 overflow-auto p-[clamp(16px,2vw,32px)] text-foreground [&>*]:shrink-0"
        onPointerDownCapture={(e) => {
          if (selection && e.target instanceof Element && !e.target.closest("[data-schedule-event]"))
            setSelection(undefined);
        }}
      >
        <header className="flex items-center justify-between gap-2">
          <h1 className="flex items-center gap-2.5 text-xl font-medium tracking-[-0.01em]" id="schedule-heading">
            <CalendarDays size={19} className="text-(--home-secondary)" />
            Scheduling
          </h1>
          <div className="flex items-center gap-3">
            {preview && <span className="text-xs text-muted">Preview</span>}
            <Button
              size="sm"
              className="rounded-lg"
              isDisabled={!visible.length || pending}
              onPress={() => setEditor({ date: includesToday ? today : date })}
            >
              <Plus size={16} />
              Add event
            </Button>
          </div>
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
                onChange={(key) => filter(String(key), "all")}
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
              onChange={(key) => filter(owner, String(key))}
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
        {!cells.some((c) => c.items.length > 0) && (
          <p role="status" className="text-sm text-muted">
            {!access.planes.length ? "No aircraft are available for scheduling." : "No events in this period."}
          </p>
        )}
        {view === "Day" ? (
          <DayGrid
            date={date}
            planes={visible}
            items={cells[0].items}
            pending={pending}
            openHandler={openHandler}
          />
        ) : (
          <div className="overflow-x-auto scroll-ps-[88px] rounded-[9px] border border-border" aria-busy={pending}>
            <div className="grid min-w-[920px] grid-cols-[88px_repeat(7,minmax(0,1fr))]">
              <div className="sticky left-0 z-10 border-b border-separator bg-(--sidebar-background) px-2 py-2 text-xs font-medium text-(--home-secondary)">
                Aircraft
              </div>
              {days.slice(0, 7).map((day) => (
                <div
                  key={day}
                  className="border-b border-separator bg-(--sidebar-background) py-2 text-center text-xs font-medium text-(--home-secondary)"
                >
                  {format(day, { weekday: "short" })}
                </div>
              ))}
              <AircraftGrid
                cells={cells}
                month={view === "Month" ? date.slice(0, 7) : undefined}
                planes={visible}
                renderDate={renderDate}
                renderItem={renderItem}
              />
            </div>
          </div>
        )}
      </section>
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-25 hidden bg-black/10 motion-safe:transition-opacity motion-safe:duration-150 lg:block dark:bg-black/25 ${
          selection && selectedAircraft ? "opacity-100" : "opacity-0"
        }`}
      />
      {selection && selectedAircraft && (
        <EventDetails
          key={[selection.item.entry.id, selection.item.category, selection.item.legIndex].join("-")}
          selection={selection}
          aircraft={selectedAircraft}
          access={access}
          preview={preview}
          today={today}
          close={closeDetails}
          retry={() => { closeDetails(); router.refresh(); }}
          edit={(event, leg) => setEditor({ date: selection.item.entry.start, event, leg })}
        />
      )}
      {editor && (
        <EventDialog
          access={{ ...access, planes }}
          preview={preview}
          initial={editor.event}
          initialLeg={editor.leg}
          saved={() => { setEditor(null); setSelection(undefined); }}
          date={editor.date}
          preferred={visible.length === 1 ? visible[0].id : ""}
          close={() => setEditor(null)}
        />
      )}
    </div>
  );
}
