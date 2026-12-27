"use client";
import { Button } from "@heroui/react";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import type { Leg, Passenger, PassengerDocument } from "../models/calendar";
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
  leg,
  change,
  index,
  plane,
}: {
  plane: string;
  leg: Leg;
  change: (leg: Leg) => void;
  index: number;
}) {
  const { passengers, requirements } = leg;
  return (
    <>
      {plane && (
        <PassengerSearch
          key={plane + "-" + passengers.length}
          plane={plane}
          exclude={passengers.map((p) => p.email.toLowerCase())}
          add={(p) =>
            change({ ...leg, passengers: [...passengers, { ...p, birth: "", phone: "", documents: [] }] })
          }
        />
      )}
      {passengers.map((p, i) => {
        const update = (patch: Partial<Passenger>) =>
          change({ ...leg, passengers: replace(passengers, i, { ...p, ...patch }) });
        return (
          <fieldset key={i} className="grid min-w-0 gap-3 border-t border-separator pt-3">
            <legend className="pr-2 text-sm font-medium">Passenger {i + 1}</legend>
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
                    onPress={() => update({ documents: p.documents.filter((_, k) => k !== j) })}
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
                onPress={() => change({ ...leg, passengers: passengers.filter((_, j) => j !== i) })}
              >
                Remove passenger
              </Button>
            </div>
          </fieldset>
        );
      })}
      {requirements.map((r, i) => (
        <div key={i} className="grid gap-3 border-t border-separator pt-3">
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
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onPress={() =>
            change({
              ...leg,
              passengers: [
                ...passengers,
                { email: "", first: "", middle: "", last: "", birth: "", phone: "", documents: [] },
              ],
            })
          }
        >
          Add passenger
        </Button>
        <Button
          variant="outline"
          size="sm"
          onPress={() =>
            change({ ...leg, requirements: [...requirements, { type: "", vendor: "", description: "" }] })
          }
        >
          Add requirement
        </Button>
      </div>
    </>
  );
}
