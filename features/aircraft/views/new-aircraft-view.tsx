"use client";

import { Button, Form, Link, Modal } from "@heroui/react";
import { Plane } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type SyntheticEvent } from "react";
import { aircraftPath, newAircraftTitle } from "@/features/dashboard/navigation";
import { savePreviewAircraft } from "../view-models/preview-aircraft";
import { AircraftEquipmentFields } from "./aircraft-equipment-fields";
import { AircraftTypeSearch } from "./aircraft-type-search";
import { HomeBaseSearch } from "./home-base-search";
import {
  AircraftField,
  AircraftFormSection,
  AircraftSelect,
  AircraftTimeFields,
  LogbookNumberFields,
  MaintenanceDueDateField,
  SchedulingColorField,
} from "./new-aircraft-fields";
import "./new-aircraft-view.css";

const primaryButtonClass = "rounded-lg bg-neutral-950 text-white";
const fieldGrid = "grid gap-4 sm:grid-cols-2";
const formWidth = "mx-auto w-full max-w-[68rem] px-4 sm:px-8";

export function NewAircraftView({ aircraftTypes }: { aircraftTypes: readonly string[] }) {
  const router = useRouter();
  const [aircraftTypeQuery, setAircraftTypeQuery] = useState("");
  const [usesAircraftLogbook, setUsesAircraftLogbook] = useState(true);
  const [pendingAircraft, setPendingAircraft] = useState<Record<string, string> | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const hasAircraftType = aircraftTypes.includes(aircraftTypeQuery.trim().toUpperCase());

  function reviewAircraft(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const details: Record<string, string> = {};
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string") details[name] = value.trim();
    }
    details.registration = details.registration.toUpperCase();
    details.type = details.type.toUpperCase();
    setSaveError(null);
    setPendingAircraft(details);
  }

  function addAircraft() {
    if (!pendingAircraft) return;

    const error = savePreviewAircraft(pendingAircraft);
    if (error) {
      setSaveError(error);
      return;
    }

    setPendingAircraft(null);
    router.replace(aircraftPath);
  }

  return (
    <section aria-labelledby="new-aircraft-heading" className="new-aircraft-view text-neutral-900">
      <header className={`${formWidth} mb-6`}>
        <h1 id="new-aircraft-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">{newAircraftTitle}</h1>
      </header>

      <Form className="flex flex-col gap-4" onSubmit={reviewAircraft}>
        <div className={`${formWidth} flex flex-col gap-4`}>
          <AircraftFormSection title="Aircraft information">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <AircraftTypeSearch aircraftTypes={aircraftTypes} query={aircraftTypeQuery} onQueryChange={setAircraftTypeQuery} />
              <AircraftField label="Aircraft registration" name="registration" placeholder="e.g. N123AB" isRequired />
              <AircraftField label="Serial number" name="serialNumber" />
              <AircraftField label="Aircraft owner" name="owner" isRequired />
              <HomeBaseSearch />
              <AircraftField label="Number of seats" name="seats" type="number" min={0} defaultValue="0" />
              <AircraftField label="Account" name="account" defaultValue="Local preview" isReadOnly />
              <SchedulingColorField />
            </div>
          </AircraftFormSection>

          <div className="grid gap-4 lg:grid-cols-2">
            <AircraftFormSection title="Fuel">
              <div className={fieldGrid}>
                <AircraftSelect label="Fuel unit" name="fuelUnit" options={["LB", "KG"]} isRequired />
                <AircraftField label="Current fuel on board" name="fuelOnBoard" type="number" min={0} step={0.01} />
                <AircraftField label="Unit price per gallon (USD)" name="fuelUnitPrice" type="number" min={0} step={0.01} />
                <AircraftField label="Fuel correction high" name="fuelCorrectionHigh" type="number" min={0} defaultValue="200" />
              </div>
            </AircraftFormSection>

            <AircraftFormSection title="Maintenance">
              <div className={fieldGrid}>
                <AircraftField label="Maintenance tracking email" name="maintenanceEmail" type="email" placeholder="name@example.com" isRequired />
                <AircraftField label="Additional tracking email" name="additionalMaintenanceEmail" type="email" />
                <AircraftField label="Maintenance contract" name="maintenanceContract" isRequired />
                <MaintenanceDueDateField />
              </div>
            </AircraftFormSection>
          </div>

          <AircraftFormSection title="Logbooks">
            <div className="max-w-xs">
              <AircraftSelect
                label="Use JetOrganizer aircraft logbook"
                name="useAircraftLogbook"
                options={["Yes", "No"]}
                value={usesAircraftLogbook ? "Yes" : "No"}
                onChange={(value) => setUsesAircraftLogbook(value === "Yes")}
              />
            </div>
            <div hidden={!usesAircraftLogbook} className="mt-8">
              <div className="grid gap-4 lg:grid-cols-2">
                <LogbookNumberFields label="Aircraft logbook" name="aircraftLogbook" isDisabled={!usesAircraftLogbook} />
                <LogbookNumberFields label="Maintenance logbook" name="maintenanceLogbook" isDisabled={!usesAircraftLogbook} />
              </div>
            </div>
          </AircraftFormSection>

          <AircraftTimeFields />
          <fieldset hidden={!hasAircraftType} disabled={!hasAircraftType} className="min-w-0">
            <AircraftEquipmentFields />
          </fieldset>
        </div>

        <footer className="sticky bottom-0 z-10 h-12 border-t border-neutral-200 bg-white">
          <div className={`${formWidth} flex h-full items-center gap-3`}>
            <p className="min-w-0 text-xs leading-4 text-neutral-600">Aircraft are saved for this browser session.</p>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Link href={aircraftPath} className="rounded-lg px-3 py-2 text-sm text-neutral-700">Cancel</Link>
              <Button type="submit" size="sm" variant="primary" className={primaryButtonClass}>Continue</Button>
            </div>
          </div>
        </footer>
      </Form>

      <Modal>
        <Modal.Backdrop
          isOpen={pendingAircraft !== null}
          onOpenChange={(isOpen) => {
            if (!isOpen) setPendingAircraft(null);
          }}
        >
          <Modal.Container>
            <Modal.Dialog className="sm:max-w-md">
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Icon className="bg-neutral-100 text-neutral-600"><Plane aria-hidden="true" size={19} /></Modal.Icon>
                <Modal.Heading>Add aircraft?</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <p className="text-sm text-neutral-600">
                  Add <strong className="font-medium text-neutral-900">{pendingAircraft?.registration}</strong> to Aircrafts for this browser session.
                </p>
                {saveError && <p role="alert" className="text-sm text-danger">{saveError}</p>}
              </Modal.Body>
              <Modal.Footer>
                <Button size="sm" variant="outline" slot="close">Keep editing</Button>
                <Button size="sm" variant="primary" className={primaryButtonClass} onPress={addAircraft}>Add aircraft</Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </section>
  );
}
