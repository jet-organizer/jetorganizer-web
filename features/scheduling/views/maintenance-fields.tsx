import { Button } from "@heroui/react";
import { AirportSearch } from "@/features/aircraft/views/home-base-search";
import { FormField } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { dateKey, format, maintenanceEnd, type Maintenance } from "../models/calendar";
import { Attachments } from "./attachments";
import { Problem, Section } from "./event-controls";
import { useState } from "react";

export function MaintenanceFields({
  value: m,
  change,
  attempted,
}: {
  value: Maintenance;
  change: (m: Maintenance) => void;
  attempted: boolean;
}) {
  const [reset, setReset] = useState(0);
  const update = (patch: Partial<Maintenance>) => change({ ...m, ...patch });
  const end = maintenanceEnd(m);
  const badWindow = [m.before, m.after].some((v) => v && !/^\d+$/.test(v));
  return (
    <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="grid gap-1">
          <FormField label="Title" value={m.title} onChange={(title) => update({ title })} isRequired />
          {attempted && !m.title.trim() && <Problem>Enter a maintenance title.</Problem>}
        </div>
        <AirportSearch
          label="Maintenance location"
          initial={m.location}
          onChange={(location) => update({ location })}
        />
        <RecordDateField
          key={reset}
          name="start"
          label="Start date"
          initial={m.start}
          required
          onChange={(start) => update({ start })}
        />
        <FormField
          label="Work scope (days)"
          type="number"
          min={1}
          step={1}
          value={m.days}
          onChange={(days) => update({ days })}
          isRequired
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {end ? (
          <span>
            Estimated end date · <strong className="font-medium">{format(end)}</strong>
          </span>
        ) : (
          <Problem>Enter a start date and at least one whole work day.</Problem>
        )}
        <Button
          variant="ghost"
          size="sm"
          onPress={() => {
            update({ start: dateKey(new Date()) });
            setReset((n) => n + 1);
          }}
        >
          Start today
        </Button>
      </div>
      <Section
        title="Scheduling window"
        invalid={badWindow}
        summary={`${m.before || 0} days before · ${m.after || 0} days after`}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            label="Window days before"
            type="number"
            min={0}
            step={1}
            value={m.before}
            onChange={(before) => update({ before })}
          />
          <FormField
            label="Window days after"
            type="number"
            min={0}
            step={1}
            value={m.after}
            onChange={(after) => update({ after })}
          />
        </div>
        {badWindow && <Problem>Enter zero or a positive whole number of days.</Problem>}
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onPress={() => update({ before: "0", after: "0" })}
        >
          Clear window days
        </Button>
      </Section>
      <Section title="Provider & notes" summary={m.mro || (m.detail ? "Notes added" : "Optional")}>
        <FormField label="MRO" value={m.mro} onChange={(mro) => update({ mro })} />
        <FormField label="Details" value={m.detail} onChange={(detail) => update({ detail })} />
      </Section>
      <Section title="Attachments" summary={`${m.files.length} ${m.files.length === 1 ? "file" : "files"}`}>
        <Attachments files={m.files} change={(files) => update({ files })} />
      </Section>
    </>
  );
}
