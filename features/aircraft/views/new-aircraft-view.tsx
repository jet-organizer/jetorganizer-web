"use client";

import { Button, Form, Link, Modal } from "@heroui/react";
import { BookOpen, Fuel, Plane } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type SyntheticEvent } from "react";
import { aircraftPath, newAircraftTitle } from "@/features/dashboard/navigation";
import { FormField, FormSection, FormSelect, RecordFormHeader } from "@/shared/ui/form-fields";
import "@/shared/ui/record-form.css";
import type { Fleet } from "../models/access";
import { saveAircraft } from "../models/actions";
import type { InitialAircraft } from "../models/aircraft-data";
import { aircraftSpecs, aircraftTypes } from "../models/catalog";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { ModuleLoading } from "@/shared/ui/module-loading";
import { savePreviewAircraft } from "../view-models/preview-aircraft";
import { AircraftEquipmentFields } from "./aircraft-equipment-fields";
import { AircraftTypeSearch } from "./aircraft-type-search";
import { HomeBaseSearch } from "./home-base-search";
import {
  AircraftTimeFields,
  LogbookNumberFields,
  MaintenanceDueDateField,
  SchedulingColorField,
} from "./new-aircraft-fields";

const primaryButtonClass = "rounded-lg";
const fieldGrid = "grid gap-4 sm:grid-cols-2";

export function NewAircraftView({ fleet, initial }: { fleet?: Fleet; initial?: InitialAircraft }) {
  const fields = initial?.fields;
  const mock = useMockMode();
  const equipment = useRef<HTMLFieldSetElement>(null);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const [aircraftTypeQuery, setAircraftTypeQuery] = useState(fields?.type ?? "");
  const [usesAircraftLogbook, setUsesAircraftLogbook] = useState(fields?.useAircraftLogbook !== "No");
  const [pendingAircraft, setPendingAircraft] = useState<Record<string, string> | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const spec = aircraftSpecs.get(aircraftTypeQuery.trim().toUpperCase());
  if (fleet && mock === null) return <ModuleLoading label="Loading aircraft" />;
  if (fleet && mock) return <div className="p-6 text-sm">Turn off mock mode in <Link href="/app/settings">Settings</Link> to manage aircraft.</div>;

  function reviewAircraft(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const details: Record<string, string> = {};
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string") details[name] = value.trim();
    }
    details.registration = details.registration.toUpperCase();
    details.type = aircraftTypeQuery.trim().toUpperCase();
    setSaveError(null);
    setPendingAircraft(details);
  }

  async function submitAircraft() {
    if (!pendingAircraft || saving) return;
    setSaving(true);
    try {
      const target = initial && { id: initial.id, revision: initial.revision };
      const error = fleet ? await saveAircraft(fleet.id, pendingAircraft, target) : savePreviewAircraft(pendingAircraft);
      if (error) {
        setSaveError(error);
        setSaving(false);
        return;
      }
      router.replace(aircraftPath);
    } catch {
      setSaveError("The aircraft could not be saved. Reload and try again.");
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="new-aircraft-heading" className="record-form-view text-foreground">
      <RecordFormHeader id="new-aircraft-heading" title={initial ? "Edit aircraft" : newAircraftTitle} parent="Aircraft" href={aircraftPath} />
      <Form className="flex flex-col gap-4" onSubmit={reviewAircraft}>
        <div className="record-form-width flex flex-col gap-4">
          <FormSection title="Aircraft information">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {initial ? <FormField label="Aircraft type" name="type" defaultValue={fields?.type} isReadOnly />
                : <AircraftTypeSearch aircraftTypes={aircraftTypes} query={aircraftTypeQuery} onQueryChange={setAircraftTypeQuery} />}
              <FormField label="Aircraft registration" name="registration" defaultValue={fields?.registration} isReadOnly={Boolean(initial)} placeholder="e.g. N123AB" isRequired />
              <FormField label="Serial number" name="serialNumber" defaultValue={fields?.serialNumber} />
              {fleet ? <FormSelect label="Aircraft owner" name="owner" isRequired
                options={Object.keys(fleet.owners).sort((a,b) => fleet.owners[a].localeCompare(fleet.owners[b], "en-US"))}
                optionLabels={fleet.owners} defaultValue={fields?.owner && fleet.owners[fields.owner] ? fields.owner : undefined} />
                : <FormField label="Aircraft owner" name="owner" isRequired />}
              <HomeBaseSearch initial={initial?.airport} />
              <FormField label="Number of seats" name="seats" defaultValue={fields?.seats ?? "0"} type="number" min={0} />
              <FormField label="Account" name="account" defaultValue={fleet?.name ?? "Local preview"} isReadOnly />
              <SchedulingColorField initial={fields?.schedulingColor} />
            </div>
          </FormSection>

          <div className="grid gap-4 xl:grid-cols-2">
            <FormSection title="Fuel">
              <div className={fieldGrid}>
                {initial ? <FormField label="Fuel unit" name="fuelUnit" defaultValue={fields?.fuelUnit} isReadOnly />
                  : <FormSelect key={spec?.piston ? "piston" : "turbine"} icon={Fuel} label="Fuel unit" name="fuelUnit"
                    options={spec?.piston ? ["GL"] : ["LB", "KG"]} isRequired />}
                <FormField label="Current fuel on board" name="fuelOnBoard" defaultValue={fields?.fuelOnBoard} type="number" min={0} step={0.01} />
                <FormField label="Unit price per gallon (USD)" name="fuelUnitPrice" defaultValue={fields?.fuelUnitPrice} isReadOnly={Boolean(initial)} type="number" min={0} step={0.01} />
                <FormField label="Fuel correction high" name="fuelCorrectionHigh" defaultValue={fields?.fuelCorrectionHigh ?? "200"} type="number" min={0} />
              </div>
            </FormSection>

            <FormSection title="Maintenance">
              <div className={fieldGrid}>
                <FormField label="Maintenance tracking email" name="maintenanceEmail" defaultValue={fields?.maintenanceEmail} type="email" placeholder="name@example.com" isRequired />
                <FormField label="Additional tracking email" name="additionalMaintenanceEmail" defaultValue={fields?.additionalMaintenanceEmail} type="email" />
                <FormField label="Maintenance contract" name="maintenanceContract" defaultValue={fields?.maintenanceContract} isRequired />
                <MaintenanceDueDateField initial={fields?.nextMaintenanceDate} />
              </div>
            </FormSection>
          </div>

          <FormSection title="Logbooks">
            <div className="max-w-xs">
              {initial ? <FormField label="Use JetOrganizer aircraft logbook" name="useAircraftLogbook" defaultValue={fields?.useAircraftLogbook} isReadOnly />
                : <FormSelect
                label="Use JetOrganizer aircraft logbook"
                icon={BookOpen}
                name="useAircraftLogbook"
                options={["Yes", "No"]}
                value={usesAircraftLogbook ? "Yes" : "No"}
                onChange={(value) => setUsesAircraftLogbook(value === "Yes")}
              />}
            </div>
            <div hidden={!usesAircraftLogbook} className="mt-8">
              <div className="grid gap-4 xl:grid-cols-2">
                <LogbookNumberFields label="Aircraft logbook" name="aircraftLogbook" initial={fields} isDisabled={!usesAircraftLogbook || Boolean(initial)} />
                <LogbookNumberFields label="Maintenance logbook" name="maintenanceLogbook" initial={fields} isDisabled={!usesAircraftLogbook || Boolean(initial)} />
              </div>
            </div>
          </FormSection>

          {spec && <AircraftTimeFields spec={spec} initial={fields} />}
          <fieldset ref={equipment} hidden={!spec} disabled={!spec} className="min-w-0">
            <AircraftEquipmentFields initial={fields} />
          </fieldset>
        </div>

        <footer>
          <div className="record-form-width">
            <p className="min-w-0 text-xs leading-4 text-muted">{fleet ? initial ? "Initial counters and logbook numbers are read-only." : "" : "Aircraft are saved for this browser session."}</p>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Link href={aircraftPath} className="rounded-lg px-3 py-2 text-sm text-foreground">Cancel</Link>
              <Button type="submit" size="sm" variant="primary" className={primaryButtonClass}>{initial ? "Save changes" : "Continue"}</Button>
            </div>
          </div>
        </footer>
      </Form>

      <Modal.Backdrop
        isOpen={pendingAircraft !== null} isDismissable={!saving}
        onOpenChange={(isOpen) => {
          if (!isOpen && !saving) setPendingAircraft(null);
        }}
      >
        <Modal.Container>
          <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
            {!saving && <Modal.CloseTrigger />}
            <Modal.Header>
              <Modal.Icon className="bg-surface-secondary text-muted"><Plane aria-hidden="true" size={19} /></Modal.Icon>
              <Modal.Heading>{initial ? "Save changes?" : "Add aircraft?"}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <p className="text-sm text-muted">
                {initial ? "Save changes to" : "Have you completed the equipment details for"} <strong className="font-medium text-foreground">{pendingAircraft?.registration}</strong>{initial ? "." : "?"}
              </p>
              {saveError && <p role="alert" className="text-sm text-danger">{saveError}</p>}
            </Modal.Body>
            <Modal.Footer>
              <Button size="sm" variant="outline" slot="close" isDisabled={saving}>Keep editing</Button>
              {!initial && <Button size="sm" variant="ghost" isDisabled={saving} onPress={() => {
                setPendingAircraft(null);
                requestAnimationFrame(() => {
                  equipment.current?.scrollIntoView({ block: "center" });
                  equipment.current?.querySelector("button")?.focus();
                });
              }}>Add equipment</Button>}
              <Button size="sm" variant="primary" className={primaryButtonClass} isPending={saving} onPress={submitAircraft}>{initial ? "Save changes" : "Add aircraft"}</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </section>
  );
}
