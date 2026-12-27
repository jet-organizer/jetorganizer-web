import { Button } from "@heroui/react";
import { ClipboardList, Files, MapPin, PlaneLanding, PlaneTakeoff, UsersRound } from "lucide-react";
import { useEffect, useRef } from "react";
import {
  airportCode,
  format,
  itineraryRows,
  itinerarySummary,
  type Access,
  type Flight,
  type Leg,
  type Passenger,
} from "../models/calendar";
import { Attachments } from "./attachments";
import { LandingCurrency } from "./landing-currency";
import { Section } from "./event-controls";

export type Segment = { index: number; stay: boolean };

function name(p: Passenger) {
  return [p.first, p.middle, p.last].filter(Boolean).join(" ") || p.email;
}

function LegSummary({ leg }: { leg: Leg }) {
  const documents = leg.passengers.flatMap((p) => p.documents.map((doc) => ({ passenger: name(p), doc })));
  return (
    <div className="grid min-w-0">
      <h4 className="mb-2 font-medium">
        {airportCode(leg.from)} → {airportCode(leg.to)}
      </h4>
      <Section
        nested
        title={
          <>
            <UsersRound size={15} /> Passengers
          </>
        }
        summary={leg.passengers.length}
      >
        {!leg.passengers.length && <p className="text-muted">No passengers added.</p>}
        {leg.passengers.map((p, i) => (
          <div key={i}>
            <p className="font-medium">{name(p)}</p>
            {name(p) !== p.email && <p className="text-muted">{p.email}</p>}
            {p.phone && <p className="text-muted">{p.phone}</p>}
          </div>
        ))}
      </Section>
      <Section
        nested
        title={
          <>
            <ClipboardList size={15} /> Requirements
          </>
        }
        summary={leg.requirements.length}
      >
        {!leg.requirements.length && <p className="text-muted">No requirements added.</p>}
        {leg.requirements.map((r, i) => (
          <div key={i}>
            <p className="font-medium">
              {r.type}
              {r.vendor && " · " + r.vendor}
            </p>
            <p className="whitespace-pre-wrap text-(--home-secondary)">{r.description}</p>
          </div>
        ))}
      </Section>
      <Section
        nested
        title={
          <>
            <Files size={15} /> Documents
          </>
        }
        summary={documents.length}
      >
        {!documents.length && <p className="text-muted">No passenger documents.</p>}
        {documents.map(({ passenger, doc }, i) => (
          <div key={i} className="grid gap-1">
            <p className="font-medium">
              {passenger} · {doc.type}
            </p>
            <p className="text-(--home-secondary)">
              {[doc.nationality, "••••" + doc.number.slice(-4), doc.expires && "Expires " + format(doc.expires)]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {!!doc.files.length && <Attachments files={doc.files} />}
          </div>
        ))}
      </Section>
    </div>
  );
}

function shortDate(date: string) {
  return format(date, { weekday: "short", month: "short", day: "numeric" });
}

export function FlightDetails({
  flight,
  plane,
  preview,
  crew,
  selected,
  select,
}: {
  flight: Flight;
  plane: string;
  preview: boolean;
  crew: Access["crew"];
  selected: Segment;
  select: (segment: Segment) => void;
}) {
  const { legs } = flight;
  const start = legs[0].date;
  const end = legs[legs.length - 1].date;
  const activeRow = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [selected.index, selected.stay]);
  return (
    <>
      <div className="mt-5">
        <h3 className="text-xl leading-7 font-semibold tracking-tight">{itinerarySummary(legs)}</h3>
        <p className="mt-1 text-(--home-secondary)">
          {flight.trip} · {legs.length} {legs.length === 1 ? "leg" : "legs"}
        </p>
        <p className="mt-0.5 text-(--home-secondary)">
          {format(start)}
          {end !== start && " – " + format(end)}
        </p>
      </div>
      <section className="mt-5 border-y border-separator py-4">
        <h4 className="mb-2 flex items-center justify-between font-medium">
          Itinerary <span className="text-xs font-normal text-(--home-secondary)">UTC</span>
        </h4>
        <div className="-mx-2 grid gap-1">
          {itineraryRows(legs).map(({ index, start, end, stayDays }) => {
            const leg = legs[index];
            const stay = stayDays > 0;
            const Icon = stay ? MapPin : leg.reference === "Arrival" ? PlaneLanding : PlaneTakeoff;
            const active = selected.index === index && selected.stay === stay;
            return (
              <Button
                key={index + "-" + stay}
                ref={active ? activeRow : undefined}
                aria-pressed={active}
                variant="ghost"
                onPress={() => select({ index, stay })}
                className={`h-auto w-full justify-start gap-3 rounded-lg px-2.5 py-2.5 text-left text-[13px] whitespace-normal ${active ? "bg-surface-secondary" : ""}`}
              >
                <Icon aria-hidden size={17} className="shrink-0 text-(--home-secondary)" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-xs font-normal text-(--home-secondary)">
                    {shortDate(start)}
                    {start !== end && " – " + shortDate(end)}
                  </span>
                  <span>
                    {stay
                      ? "Located at " + airportCode(leg.to)
                      : airportCode(leg.from) + " → " + airportCode(leg.to)}
                  </span>
                </span>
                <span className="grid shrink-0 gap-0.5 text-right tabular-nums">
                  {stay ? (
                    `${stayDays} ${stayDays === 1 ? "day" : "days"}`
                  ) : (
                    <>
                      {leg.time}
                      <span className="text-xs font-normal text-(--home-secondary)">{leg.reference}</span>
                    </>
                  )}
                </span>
              </Button>
            );
          })}
        </div>
      </section>
      <section className="grid gap-2 py-4">
        <h4 className="flex justify-between font-medium">
          Crew <span className="text-xs text-muted">Entire trip</span>
        </h4>
        {!flight.crew.length && <p className="text-muted">No crew assigned.</p>}
        {flight.crew.map((id) => {
          const member = crew.find((c) => c.id === id);
          return (
            <div key={id} className="flex justify-between gap-4">
              <span>{member?.name ?? "Crew member unavailable"}</span>
              <span className="text-right text-(--home-secondary)">{flight.pic === id ? "PIC" : flight.sic === id ? "SIC" : member?.roles.join(", ")}</span>
            </div>
          );
        })}
      </section>
      <LandingCurrency flight={flight} plane={plane} preview={preview} crew={crew} />
      {selected.stay ? (
        <div className="border-t border-separator pt-4">
          <h4 className="font-medium">Located at {airportCode(legs[selected.index].to)}</h4>
          <p className="mt-1 text-(--home-secondary)">
            Select a flight leg to view its passengers, requirements and documents.
          </p>
        </div>
      ) : (
        <LegSummary key={selected.index} leg={legs[selected.index]} />
      )}
    </>
  );
}
