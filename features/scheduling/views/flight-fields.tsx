import { Button, Checkbox, Label, SearchField, TimeField } from "@heroui/react";
import { parseTime } from "@internationalized/date";
import { ArrowLeftRight, MapPin, Plus, UsersRound } from "lucide-react";
import { Fragment, useState } from "react";
import { AirportSearch } from "@/features/aircraft/views/home-base-search";
import { FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import {
  airportCode,
  changeTrip,
  format,
  fullDaysBetween,
  legIssue,
  mirror,
  newLeg,
  timingIssue,
  tripWouldLoseData,
  validDate,
  type Access,
  type Flight,
  type Leg,
} from "../models/calendar";
import { assignPosition } from "../models/currency";
import { Choices, Problem, Section } from "./event-controls";
import { LandingCurrency } from "./landing-currency";
import { LegDetails } from "./leg-details";

function Crew({
  plane,
  options,
  flight,
  change,
}: {
  plane: string;
  options: Access["crew"];
  flight: Flight;
  change: (next: Flight) => void;
}) {
  const [term, setTerm] = useState("");
  const selected = flight.crew;
  const pilots = options.filter(c => c.aircraft !== null);
  const additional = options.filter(c => c.id !== flight.pic && c.id !== flight.sic);
  const matches = additional.filter((c) =>
    [c.name, ...c.roles].join(" ").toLowerCase().includes(term.trim().toLowerCase()),
  );
  const names = options.filter((c) => selected.includes(c.id)).map((c) => c.name);
  return (
    <Section
      title={
        <>
          <UsersRound size={16} /> Crew members
        </>
      }
      summary={`${selected.length} assigned · Entire trip`}
    >
      {!!names.length && <p className="text-xs text-(--home-secondary)">{names.join(", ")}</p>}
      {names.length < selected.length && (
        <p className="text-xs text-muted">Existing assignments outside your crew list will be preserved.</p>
      )}
      {!!plane && (pilots.length || flight.pic || flight.sic) ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {(["pic", "sic"] as const).map(seat => {
            const current = flight[seat];
            const other = flight[seat === "pic" ? "sic" : "pic"];
            const choices = pilots.filter(p => p.id !== other);
            const labels = Object.fromEntries(choices.map(p => [p.id, p.name]));
            if (current && !labels[current]) labels[current] = "Existing pilot unavailable";
            return <FormSelect key={seat} label={seat === "pic" ? "Pilot in command (PIC)" : "Second in command (SIC)"}
              options={["none", ...Object.keys(labels)]} optionLabels={{ none: "Unassigned", ...labels }}
              value={current ?? "none"}
              onChange={key => { if (key) change(assignPosition(flight, seat, key === "none" ? null : String(key))); }} />;
          })}
        </div>
      ) : plane && <p className="text-sm text-muted">No pilots assigned to this aircraft.</p>}
      {additional.length > 0 && (
        <SearchField variant="secondary" value={term} onChange={setTerm} aria-label="Search crew">
          <Label>Additional crew</Label>
          <SearchField.Group className="rounded-field border border-border bg-field shadow-none">
            <SearchField.SearchIcon />
            <SearchField.Input className="min-w-0 flex-1" placeholder="Search by name or role" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      )}
      <div className="grid max-h-48 gap-2 overflow-y-auto p-1 sm:grid-cols-2">
        {!matches.length && (!plane || !!additional.length) && (
          <span className="text-sm text-muted">
            {!plane ? "Choose an aircraft to see available crew." :
              options.length ? "No matching crew members." : "No available crew members for this aircraft."}
          </span>
        )}
        {matches.map((c) => (
          <Checkbox
            variant="secondary"
            key={c.id}
            isSelected={selected.includes(c.id)}
            onChange={(checked) => change({ ...flight, crew: checked ? [...selected, c.id] : selected.filter((id) => id !== c.id) })}
          >
            <Checkbox.Content className="gap-2 text-sm">
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <span>
                {c.name} <span className="text-xs text-muted">{c.roles.join(", ")}</span>
              </span>
            </Checkbox.Content>
          </Checkbox>
        ))}
      </div>
    </Section>
  );
}

type Props = {
  preview: boolean;
  flight: Flight;
  initialLeg?: number;
  plane: string;
  crew: Access["crew"];
  attempted: boolean;
  change: (flight: Flight) => void;
  confirm: (message: string, accept: () => void) => void;
};

export function FlightFields({ preview, flight, initialLeg = 0, plane, crew, change, attempted, confirm }: Props) {
  const { trip, legs } = flight;
  const [swaps, setSwaps] = useState<Record<number, number>>({});
  function selectTrip(type: string) {
    if (type === trip) return;
    const next = changeTrip(flight, type);
    if (tripWouldLoseData(flight, next)) {
      confirm(
        `Switching to ${type} will replace the route or remove extra legs and their passengers, documents and requirements. Continue?`,
        () => change(next),
      );
    } else change(next);
  }
  return (
    <>
      <Choices
        label="Trip type"
        options={["One way", "Round trip", "Multi-leg"]}
        value={trip}
        change={selectTrip}
      />
      <div className="grid gap-2">
        {legs.map((leg, i) => {
          const reversed = trip === "Round trip" && i === 1;
          const prior = legs[i - 1];
          const stay = prior && fullDaysBetween(prior.date, leg.date);
          const timing = timingIssue(leg, prior);
          const issue = legIssue(leg, prior);
          const update = (patch: Partial<Leg>) =>
            change(
              mirror({
                ...flight,
                legs: legs.map((l, j) => (i === j ? { ...leg, ...patch } : l)),
              }),
            );
          const route =
            leg.from || leg.to
              ? airportCode(leg.from) + " → " + airportCode(leg.to)
              : reversed
                ? "Mirrors outbound"
                : "Select airports";
          const name = trip === "Round trip" ? (reversed ? "Return" : "Outbound") : "Leg " + (i + 1);
          const invalid = !!timing || (attempted && !!issue);
          return (
            <Fragment key={i}>
              {stay > 0 && prior.to && (
                <div className="flex items-center gap-1.5 px-4 py-0.5 text-xs text-(--home-secondary)">
                  <MapPin size={13} /> Located at {airportCode(prior.to)} · {stay} full{" "}
                  {stay === 1 ? "day" : "days"}
                </div>
              )}
              <Section
                initial={i === initialLeg || (trip === "Multi-leg" && !leg.to)}
                invalid={invalid}
                title={
                  <>
                    <span className="rounded-md bg-default/70 px-2 py-1 text-xs">{name}</span>
                    {route}
                  </>
                }
                summary={
                  invalid
                    ? "Check details"
                    : [
                        validDate(leg.date) && format(leg.date, { month: "short", day: "numeric" }),
                        leg.reference + " " + leg.time + " UTC",
                        !!leg.passengers.length && `${leg.passengers.length} pax`,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                }
              >
                {!reversed && (
                  <div key={swaps[i] ?? 0} className="grid min-w-0 gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                    <AirportSearch label="From" initial={leg.from} onChange={(from) => update({ from })} />
                    <Button
                      aria-label="Swap airports"
                      size="sm"
                      variant="ghost"
                      isIconOnly
                      isDisabled={!leg.from && !leg.to}
                      className="justify-self-center sm:mb-1 max-sm:-my-2"
                      onPress={() => {
                        setSwaps((prev) => ({ ...prev, [i]: (prev[i] ?? 0) + 1 }));
                        update({ from: leg.to, to: leg.from });
                      }}
                    >
                      <ArrowLeftRight size={15} />
                    </Button>
                    <AirportSearch label="To" initial={leg.to} onChange={(to) => update({ to })} />
                  </div>
                )}
                {attempted && (!leg.from || !leg.to) && (
                  <Problem>
                    {reversed ? "Select both outbound airports." : "Select both airports from the search results."}
                  </Problem>
                )}
                <div className="grid min-w-0 grid-cols-1 min-[380px]:grid-cols-[minmax(0,1fr)_104px] items-start gap-3 sm:grid-cols-[1fr_1fr_126px]">
                  <div className="col-span-full grid gap-1.5 sm:col-span-1">
                    <span className="text-sm font-medium">Time reference</span>
                    <Choices
                      label="Time reference"
                      value={leg.reference}
                      options={["Departure", "Arrival"]}
                      change={(reference) => update({ reference })}
                    />
                  </div>
                  <RecordDateField
                    label="Date"
                    name={"date" + i}
                    initial={leg.date}
                    required
                    onChange={(date) => update({ date })}
                  />
                  <TimeField
                    aria-label="Time (UTC)"
                    hourCycle={24}
                    granularity="minute"
                    isRequired
                    value={leg.time ? parseTime(leg.time) : null}
                    onChange={(time) => update({ time: time?.toString().slice(0, 5) ?? "" })}
                  >
                    <Label className="text-sm font-medium">Time (UTC)</Label>
                    <TimeField.Group className="w-full rounded-field border border-border bg-field shadow-none focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus">
                      <TimeField.Input>{(segment) => <TimeField.Segment segment={segment} />}</TimeField.Input>
                    </TimeField.Group>
                  </TimeField>
                </div>
                {timing && <Problem>{timing}</Problem>}
                <LegDetails
                  preview={preview}
                  plane={plane}
                  index={i}
                  leg={leg}
                  attempted={attempted}
                  outbound={reversed ? legs[0].passengers : undefined}
                  change={update}
                />
                {trip === "Multi-leg" && legs.length > 2 && i === legs.length - 1 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="justify-self-end text-danger"
                    onPress={() =>
                      confirm("Remove this leg and all of its passengers, documents and requirements?", () =>
                        change({ ...flight, legs: legs.slice(0, -1) }),
                      )
                    }
                  >
                    Remove leg
                  </Button>
                )}
              </Section>
            </Fragment>
          );
        })}
        {trip === "Multi-leg" && legs.length < 10 && (
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onPress={() => {
              const prior = legs[legs.length - 1];
              change({ ...flight, legs: [...legs, { ...newLeg(prior.date), from: prior.to, time: prior.time }] });
            }}
          >
            <Plus size={14} />
            Add leg
          </Button>
        )}
      </div>
      <Crew key={plane} plane={plane} options={crew} flight={flight} change={change} />
      <LandingCurrency plane={plane} preview={preview} flight={flight} crew={crew} />
    </>
  );
}
