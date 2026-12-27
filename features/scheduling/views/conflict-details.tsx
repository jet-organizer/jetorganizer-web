import { Button } from "@heroui/react";
import { useState, useTransition } from "react";
import { loadConflictPage } from "../models/actions";
import { format, fullDaysBetween, shift, type Payload } from "../models/calendar";

type Props = {
  plane: string;
  registration?: string;
  id?: string;
  kind: Payload["kind"];
  start: string;
  end: string;
  initial: Awaited<ReturnType<typeof loadConflictPage>>;
};

export function ConflictDetails({ plane, registration, id, kind, start, end, initial }: Props) {
  const [page, setPage] = useState({ date: start, conflicts: initial });
  const [loading, transition] = useTransition();
  // read_schedule returns the events intersecting 42 days, including both endpoints.
  const more = fullDaysBetween(page.date, end) >= 41;
  const last = more ? shift(page.date, 41) : end;
  function load(date: string) {
    transition(async () => {
      try {
        const conflicts = await loadConflictPage(plane, id, kind, date, end);
        setPage({ date, conflicts });
      } catch {
        setPage({ date, conflicts: null });
      }
    });
  }
  return (
    <div className="grid gap-3">
      <p>
        Maintenance overlaps another event for {registration} during {format(start)} – {format(end)}.
      </p>
      {(more || page.date !== start) && (
        <div className="flex flex-wrap items-center justify-between gap-1">
          <Button
            size="sm"
            variant="outline"
            isDisabled={loading || page.date === start}
            onPress={() => load(shift(page.date, -42))}
          >
            Previous
          </Button>
          <span className="text-xs">
            {format(page.date)} – {format(last)}
          </span>
          <Button
            size="sm"
            variant="outline"
            isDisabled={loading || !more}
            onPress={() => load(shift(page.date, 42))}
          >
            Next
          </Button>
        </div>
      )}
      <div aria-live="polite" aria-busy={loading}>
        {page.conflicts === null ? (
          <Button size="sm" variant="outline" isDisabled={loading} onPress={() => load(page.date)}>
            Retry loading conflicts
          </Button>
        ) : page.conflicts.length ? (
          <ul className="grid gap-2">
            {page.conflicts.map((conflict, i) => (
              <li key={i} className="rounded-lg border border-border p-3">
                <div className="font-medium text-foreground">{conflict.title}</div>
                {format(conflict.start)} – {format(conflict.end)}
              </li>
            ))}
          </ul>
        ) : (
          <p>No conflicting events to display in this date range.</p>
        )}
      </div>
      <p>Save this schedule anyway?</p>
    </div>
  );
}
