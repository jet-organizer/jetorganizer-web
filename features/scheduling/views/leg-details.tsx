"use client";
import { useState } from "react";
import { Button } from "@heroui/react";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import {
  passengerIssue,
  passengersToCopy,
  type Leg,
  type Passenger,
  type PassengerDocument,
} from "../models/calendar";
import { Section, Problem } from "./event-controls";
import { PassengerSearch } from "./passenger-search";
import { Attachments } from "./attachments";

const options = [
  "Hotel",
  "Catering",
  "FBO",
  "Dispatcher",
  "Accommodation",
  "Fuel",
  "Navigation & Planning",
  "Transport",
  "Insurance",
  "Maintenance",
  "Internal",
  "External",
  "Oriental Fuel Company",
];
const grid = "grid gap-3 sm:grid-cols-2";
const replace = <T,>(list: T[], i: number, item: T) => list.map((v, j) => (i === j ? item : v));

export function LegDetails({
  preview,
  leg,
  change,
  index,
  plane,
  outbound,
  attempted,
}: {
  preview: boolean;
  outbound?: Passenger[];
  attempted: boolean;
  plane: string;
  leg: Leg;
  change: (leg: Leg) => void;
  index: number;
}) {
  const { passengers, requirements } = leg;
  // Date pickers keep local segments. Remount shifted fields after deleting a row.
  const [revision, setRevision] = useState(0);
  const copies = passengersToCopy(outbound ?? [], passengers);
  function addPassenger(email = "") {
    change({
      ...leg,
      passengers: [...passengers, { email, first: "", middle: "", last: "", birth: "", phone: "", documents: [] }],
    });
  }
  const missingPassengers = passengers.some(passengerIssue);
  const missingRequests = requirements.some((r) => !r.type || !r.description.trim());
  return (
    <div className="grid min-w-0">
      <Section
        nested
        title="Passengers"
        invalid={attempted && missingPassengers}
        summary={missingPassengers ? `${passengers.length} · Incomplete` : String(passengers.length)}
      >
        <div className="flex flex-wrap items-end gap-2">
          {plane && (
            <div className="min-w-0 flex-1 basis-52">
              <PassengerSearch
                preview={preview}
                key={plane + "-" + passengers.length}
                plane={plane}
                exclude={passengers.map((p) => p.email.trim().toLowerCase())}
                create={addPassenger}
                add={(p) =>
                  change({ ...leg, passengers: [...passengers, { ...p, birth: "", phone: "", documents: [] }] })
                }
              />
            </div>
          )}
          <Button variant="outline" size="sm" onPress={() => addPassenger()}>
            Add passenger
          </Button>
        </div>
        {copies.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onPress={() => change({ ...leg, passengers: [...passengers, ...copies] })}
            >
              Copy passengers from outbound ({copies.length})
            </Button>
            <span className="text-xs text-muted">Includes documents. Existing passengers stay unchanged.</span>
          </div>
        )}
        {passengers.map((p, i) => {
          const update = (patch: Partial<Passenger>) =>
            change({ ...leg, passengers: replace(passengers, i, { ...p, ...patch }) });
          return (
            <Section
              key={revision + "-" + i}
              title={
                <span className="truncate">
                  {[p.first, p.last].filter(Boolean).join(" ") || p.email || "Passenger " + (i + 1)}
                </span>
              }
              initial={!p.email}
              invalid={attempted && !!passengerIssue(p)}
              summary={
                passengerIssue(p)
                  ? "Incomplete"
                  : `${p.documents.length} ${p.documents.length === 1 ? "document" : "documents"}`
              }
            >
              {attempted && passengerIssue(p) && <Problem>{passengerIssue(p)}</Problem>}
              <div className={grid}>
                <FormField
                  label="Email"
                  type="email"
                  value={p.email}
                  onChange={(email) => update({ email })}
                  isRequired
                />
                <FormField label="Phone" type="tel" value={p.phone} onChange={(phone) => update({ phone })} />
                <FormField label="First name" value={p.first} onChange={(first) => update({ first })} />
                <FormField label="Middle name" value={p.middle} onChange={(middle) => update({ middle })} />
                <FormField label="Last name" value={p.last} onChange={(last) => update({ last })} />
                <RecordDateField
                  label="Date of birth"
                  name={index + "-birth-" + i}
                  initial={p.birth}
                  onChange={(birth) => update({ birth })}
                />
              </div>
              {p.documents.map((doc, j) => {
                const edit = (patch: Partial<PassengerDocument>) =>
                  update({ documents: replace(p.documents, j, { ...doc, ...patch }) });
                return (
                  <div className="grid gap-3 rounded-lg border border-border p-3" key={j}>
                    <div className={grid}>
                      <FormField
                        label="Document type"
                        value={doc.type}
                        onChange={(type) => edit({ type })}
                        isRequired
                      />
                      <FormField
                        label="Document number"
                        value={doc.number}
                        onChange={(number) => edit({ number })}
                        isRequired
                      />
                      <RecordDateField
                        name={[index, i, j, "issued"].join("-")}
                        label="Issue date"
                        initial={doc.issued}
                        onChange={(issued) => edit({ issued })}
                      />
                      <RecordDateField
                        name={[index, i, j, "expires"].join("-")}
                        label="Expiration date"
                        initial={doc.expires}
                        onChange={(expires) => edit({ expires })}
                      />
                      <FormField
                        label="Nationality"
                        value={doc.nationality}
                        onChange={(nationality) => edit({ nationality })}
                      />
                    </div>
                    <Attachments files={doc.files} change={(files) => edit({ files })} />
                    <Button
                      variant="ghost"
                      size="sm"
                      onPress={() => {
                        setRevision((n) => n + 1);
                        update({ documents: p.documents.filter((_, k) => k !== j) });
                      }}
                    >
                      Remove document
                    </Button>
                  </div>
                );
              })}
              <div className="flex flex-wrap gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onPress={() =>
                    update({
                      documents: [
                        ...p.documents,
                        { type: "", number: "", issued: "", expires: "", nationality: "", files: [] },
                      ],
                    })
                  }
                >
                  Add document
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    setRevision((n) => n + 1);
                    change({ ...leg, passengers: passengers.filter((_, j) => j !== i) });
                  }}
                >
                  Remove passenger
                </Button>
              </div>
            </Section>
          );
        })}
      </Section>
      <Section
        nested
        title="Requirements"
        invalid={attempted && missingRequests}
        summary={missingRequests ? `${requirements.length} · Incomplete` : String(requirements.length)}
      >
        {requirements.map((r, i) => (
          <div key={i} className="grid gap-3 border-t border-separator pt-3">
            {attempted && (!r.type || !r.description.trim()) && (
              <Problem>Choose a type and enter a description.</Problem>
            )}
            <div className={grid}>
              <FormSelect
                label="Requirement type"
                options={options}
                isRequired
                value={r.type || null}
                onChange={(value) =>
                  change({ ...leg, requirements: replace(requirements, i, { ...r, type: String(value) }) })
                }
              />
              <FormField
                label="Vendor"
                value={r.vendor}
                onChange={(vendor) => change({ ...leg, requirements: replace(requirements, i, { ...r, vendor }) })}
              />
            </div>
            <FormField
              label="Description"
              value={r.description}
              isRequired
              onChange={(description) =>
                change({ ...leg, requirements: replace(requirements, i, { ...r, description }) })
              }
            />
            <Button
              variant="ghost"
              size="sm"
              onPress={() => change({ ...leg, requirements: requirements.filter((_, j) => j !== i) })}
            >
              Remove requirement
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          onPress={() =>
            change({ ...leg, requirements: [...requirements, { type: "", vendor: "", description: "" }] })
          }
        >
          Add requirement
        </Button>
      </Section>
    </div>
  );
}
