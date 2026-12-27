"use client";

import { Accordion, Label, Switch, TextArea, TextField } from "@heroui/react";
import { LifeBuoy, Palette, Plane, Radar, Wind } from "lucide-react";
import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import {
  acarsEquipment,
  adsEquipment,
  cpdlcEquipment,
  flightTypes,
  pbcsEquipment,
  radioEquipment,
  rnavEquipment,
  transponderTypes,
  wakeTurbulenceCategories,
} from "./aircraft-equipment-options";
import type { Fields } from "../models/aircraft-data";
import { FormField as Field, FormSection, FormSelect as Select } from "@/shared/ui/form-fields";

const EquipmentDefaults = createContext<Fields>({});

function FormField(props: React.ComponentProps<typeof Field> & { name: string }) {
  const defaults = useContext(EquipmentDefaults);
  return <Field {...props} defaultValue={defaults[props.name]} />;
}

function FormSelect(props: React.ComponentProps<typeof Select> & { name: string }) {
  const defaults = useContext(EquipmentDefaults);
  return <Select {...props} defaultValue={defaults[props.name] || undefined} />;
}

const fieldGrid = "grid gap-4 sm:grid-cols-2";
const optionGrid = "grid gap-4 sm:grid-cols-2";

function EquipmentPanel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Accordion.Item id={id} className="rounded-lg border border-border data-expanded:bg-surface-secondary">
      <Accordion.Heading>
        <Accordion.Trigger className="px-3 text-sm font-medium text-foreground sm:px-4">
          {title}
          <Accordion.Indicator className="text-muted" />
        </Accordion.Trigger>
      </Accordion.Heading>
      <Accordion.Panel>
        <Accordion.Body className="px-3 pb-4 sm:px-4">
          <div data-equipment-panel={id}>{children}</div>
        </Accordion.Body>
      </Accordion.Panel>
    </Accordion.Item>
  );
}

function EquipmentSwitch({
  name,
  label,
  onChange,
}: {
  name: string;
  label: string;
  onChange?: (selected: boolean) => void;
}) {
  return (
    <Switch defaultSelected={useContext(EquipmentDefaults)[name] === "true"} size="sm" name={name} value="true" onChange={onChange}>
      <Switch.Content>
        <Switch.Control><Switch.Thumb /></Switch.Control>
        <Label className="text-sm text-foreground">{label}</Label>
      </Switch.Content>
    </Switch>
  );
}

function EquipmentGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-lg border border-border px-3 pb-3">
      <legend className="px-1 text-sm font-medium text-foreground">{title}</legend>
      <div className="mt-2 grid gap-4">{children}</div>
    </fieldset>
  );
}

function EquipmentTextArea({ name, label, placeholder }: { name: string; label: string; placeholder?: string }) {
  return (
    <TextField defaultValue={useContext(EquipmentDefaults)[name]} name={name} aria-label={label}>
      <Label className="text-sm font-medium text-foreground">{label}</Label>
      <TextArea fullWidth rows={2} placeholder={placeholder} className="rounded-field border border-border bg-field" />
    </TextField>
  );
}

function EquipmentOptions({ name, options }: { name: string; options: readonly (readonly [string, string])[] }) {
  return (
    <div className={optionGrid}>
      {options.map(([code, label]) => (
        <EquipmentSwitch key={code} name={`${name}.${code}`} label={`${code} — ${label}`} />
      ))}
    </div>
  );
}

function DinghyFields({ number }: { number: number }) {
  const name = `equipment.dinghies.${number}`;
  const [isAvailable, setIsAvailable] = useState(useContext(EquipmentDefaults)[name + ".available"] === "true");

  return (
    <div className="min-w-0 space-y-2">
      <EquipmentSwitch name={`${name}.available`} label={`Dinghy ${number}`} onChange={setIsAvailable} />
      <div hidden={!isAvailable}>
        <FormField
          name={`${name}.capacity`}
          label={`Dinghy ${number} capacity`}
          type="number"
          min={0}
          step={1}
          placeholder="0"
          isDisabled={!isAvailable}
        />
      </div>
    </div>
  );
}

function DinghiesFields() {
  const [areAvailable, setAreAvailable] = useState(useContext(EquipmentDefaults)["equipment.dinghiesAvailable"] === "true");

  return (
    <EquipmentGroup title="Dinghies">
      <EquipmentSwitch name="equipment.dinghiesAvailable" label="Dinghies available" onChange={setAreAvailable} />
      <fieldset hidden={!areAvailable} disabled={!areAvailable} className="min-w-0">
        <legend className="text-sm font-medium text-foreground">Dinghies total capacity</legend>
        <div className="mt-2 grid gap-4">
          <div className={`${optionGrid} lg:grid-cols-3`}>
            {[1, 2, 3, 4, 5, 6].map((number) => <DinghyFields key={number} number={number} />)}
          </div>
          <div className={fieldGrid}>
            <FormSelect icon={LifeBuoy} name="equipment.dinghiesCovered" label="Covered" options={["Yes", "No"]} />
            <FormSelect icon={Palette} name="equipment.dinghiesColor" label="Color" options={["Yellow", "Orange", "Red"]} />
          </div>
        </div>
      </fieldset>
    </EquipmentGroup>
  );
}

function SurvivalFields() {
  return (
    <div className={fieldGrid}>
      <EquipmentGroup title="Emergency radio">
        <EquipmentOptions name="equipment.emergencyRadio" options={[["UHF", "Ultra high frequency"], ["VHF", "Very high frequency"], ["ELT", "Emergency locator transmitter"]]} />
      </EquipmentGroup>
      <EquipmentGroup title="Regional survival equipment">
        <div className={optionGrid}>
          {["Polar", "Desert", "Maritime", "Jungle"].map((region) => (
            <EquipmentSwitch key={region} name={`equipment.survival.${region}`} label={region} />
          ))}
        </div>
      </EquipmentGroup>
      <EquipmentGroup title="Life jackets">
        <div className={optionGrid}>
          {["Lighted", "Fluorescent", "UHF", "VHF"].map((feature) => (
            <EquipmentSwitch key={feature} name={`equipment.lifeJackets.${feature}`} label={feature} />
          ))}
        </div>
      </EquipmentGroup>
      <DinghiesFields />
      <div className="sm:col-span-2">
        <EquipmentTextArea name="equipment.survivalRemarks" label="Survival equipment remarks" />
      </div>
    </div>
  );
}

const adsCodesRequiringModeS = new Set<string>(["B1", "B2", "U1", "U2"]);

function CapabilitiesFields() {
  const defaults = useContext(EquipmentDefaults);
  const [modeSRequirements, setModeSRequirements] = useState<Set<string>>(() => new Set([...adsCodesRequiringModeS].filter(code => defaults["equipment.ads." + code] === "true")));

  function updateModeSRequirement(code: string, selected: boolean) {
    setModeSRequirements((previous) => {
      const next = new Set(previous);
      if (selected) next.add(code);
      else next.delete(code);
      return next;
    });
  }

  return (
    <div className="grid gap-4">
      <div className={fieldGrid}>
        <FormSelect icon={Radar} label="Transponder" name="equipment.transponder" options={transponderTypes} />
        <div className="self-end py-2">
          <EquipmentSwitch name="equipment.canMandate" label="Include CANMANDATE" />
        </div>
      </div>
      <EquipmentGroup title="ADS equipment">
        <div className={optionGrid}>
          {adsEquipment.map(([code, label]) => (
            <EquipmentSwitch
              key={code}
              name={`equipment.ads.${code}`}
              label={`${code} — ${label}`}
              onChange={adsCodesRequiringModeS.has(code) ? (selected) => updateModeSRequirement(code, selected) : undefined}
            />
          ))}
        </div>
        <div className="max-w-xs">
          <FormField
            label="Mode S hex code"
            name="equipment.modeSHexCode"
            placeholder="e.g. A1B2C3"
            isRequired={modeSRequirements.size > 0}
          />
        </div>
      </EquipmentGroup>
      <EquipmentGroup title="CPDLC">
        <EquipmentOptions name="equipment.cpdlc" options={cpdlcEquipment} />
      </EquipmentGroup>
      <EquipmentGroup title="PBCS">
        <EquipmentOptions name="equipment.pbcs" options={pbcsEquipment} />
      </EquipmentGroup>
      <EquipmentGroup title="RNAV and RNP equipment">
        <EquipmentOptions name="equipment.rnav" options={rnavEquipment} />
      </EquipmentGroup>
      <EquipmentGroup title="ACARS and SATCOM">
        <EquipmentOptions name="equipment.acars" options={acarsEquipment} />
        <div className="max-w-xs">
          <FormField label="Satellite phone number" name="equipment.satellitePhone" type="tel" />
        </div>
      </EquipmentGroup>
    </div>
  );
}

export function AircraftEquipmentFields({ initial = {} }: { initial?: Fields }) {
  const [expandedPanels, setExpandedPanels] = useState<Set<string | number>>(() => new Set());

  function revealInvalidField(event: FormEvent<HTMLDivElement>) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const panel = input.closest<HTMLElement>("[data-equipment-panel]")?.dataset.equipmentPanel;
    if (!panel || expandedPanels.has(panel)) return;

    setExpandedPanels(new Set([panel]));
    requestAnimationFrame(() => input.focus());
  }

  return (
    <EquipmentDefaults.Provider value={initial}>
    <FormSection title="Equipment">
      <div onInvalidCapture={revealInvalidField}>
        <Accordion
          hideSeparator
          expandedKeys={expandedPanels}
          onExpandedChange={setExpandedPanels}
          className="gap-2"
        >
          <EquipmentPanel id="information" title="Aircraft information">
            <div className={fieldGrid}>
              <FormField label="Basic operating weight (lb)" name="equipment.basicOperatingWeight" type="number" min={0} step={0.01} />
              <FormSelect icon={Plane} label="Type of flight" name="equipment.flightType" options={flightTypes} />
              <FormSelect icon={Wind} label="Wake turbulence category" name="equipment.wakeTurbulenceCategory" options={wakeTurbulenceCategories} />
              <FormField label="SELCAL ID" name="equipment.selcalId" />
            </div>
          </EquipmentPanel>
          <EquipmentPanel id="survival" title="Survival equipment">
            <SurvivalFields />
          </EquipmentPanel>
          <EquipmentPanel id="emergency" title="Emergency contact and aircraft operator / owner">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Operator name" name="equipment.operatorName" />
              <FormField label="Contact phone" name="equipment.contactPhone" type="tel" />
              <FormField label="Contact name" name="equipment.contactName" />
              <div className="sm:col-span-2 lg:col-span-3">
                <EquipmentTextArea name="equipment.airborneContact" label="Airborne contact" placeholder="Phone number, email, or text messaging address" />
              </div>
            </div>
          </EquipmentPanel>
          <EquipmentPanel id="capabilities" title="Aircraft equipment and capabilities">
            <CapabilitiesFields />
          </EquipmentPanel>
          <EquipmentPanel id="radio" title="Radio communications, navigation, and approach aids">
            <div className="grid gap-4">
              <EquipmentSwitch name="equipment.standardRadio" label="Use standard equipment (VHF radio, VOR, ILS)" />
              <div className={`${optionGrid} lg:grid-cols-3`}>
                {radioEquipment.map((option) => (
                  <EquipmentSwitch key={option} name={`equipment.radio.${option}`} label={option} />
                ))}
              </div>
            </div>
          </EquipmentPanel>
        </Accordion>
      </div>
    </FormSection>
    </EquipmentDefaults.Provider>
  );
}
