import { ProgressBar } from "@heroui/react";
import { Paperclip, Wrench } from "lucide-react";
import { airportCode, format, maintenanceProgress, type Entry, type Maintenance } from "../models/calendar";
import { Attachments } from "./attachments";
import { Section } from "./event-controls";

function days(value: number) {
  return value + (value === 1 ? " day" : " days");
}

export function MaintenanceDetails({ entry, work, today }: { entry: Entry; work?: Maintenance; today: string }) {
  const progress = maintenanceProgress(entry.start, entry.end, today);
  return (
    <>
      <h3 className="mt-5 flex items-center gap-2 text-xl leading-7 font-semibold tracking-tight">
        <Wrench size={18} className="shrink-0 text-danger" aria-hidden />
        {entry.title || "Maintenance"}
      </h3>
      <section className="my-5 grid gap-3 border-y border-separator py-5">
        <h4 className="font-medium">Schedule</h4>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 [&_dd]:text-right [&_dt]:text-(--home-secondary)">
          <dt>Start date</dt>
          <dd>{format(entry.start)}</dd>
          <dt>Estimated end</dt>
          <dd>{format(entry.end)}</dd>
          <dt>Calendar days</dt>
          <dd>{progress.days}</dd>
          {work && (
            <>
              <dt>Work scope</dt>
              <dd>{days(Number(work.days))}</dd>
            </>
          )}
        </dl>
        <div className="flex items-center gap-3">
          <ProgressBar
            aria-label="Scheduled days"
            value={progress.day}
            maxValue={progress.days}
            className="flex-1"
          >
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
          <span className="text-xs text-(--home-secondary)">{progress.label}</span>
        </div>
      </section>
      {work && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 [&_dd]:text-right [&_dt]:text-(--home-secondary)">
            <dt>Location</dt>
            <dd>{work.location ? airportCode(work.location) : "Not specified"}</dd>
            <dt>MRO</dt>
            <dd>{work.mro || "Not specified"}</dd>
          </dl>
          <h4 className="mt-5 font-medium">Scheduling window</h4>
          <p className="mt-1 text-(--home-secondary)">
            {days(+work.before)} before · {days(+work.after)} after
          </p>
          {work.detail && (
            <>
              <h4 className="mt-5 font-medium">Description</h4>
              <p className="mt-1 whitespace-pre-wrap text-(--home-secondary)">{work.detail}</p>
            </>
          )}
          <div className="mt-5">
            <Section
              nested
              title={
                <>
                  <Paperclip size={15} /> Attachments
                </>
              }
              summary={work.files.length}
            >
              {work.files.length ? (
                <Attachments files={work.files} />
              ) : (
                <p className="text-muted">No attachments.</p>
              )}
            </Section>
          </div>
        </>
      )}
    </>
  );
}
