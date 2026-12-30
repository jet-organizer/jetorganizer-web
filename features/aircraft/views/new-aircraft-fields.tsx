"use client";

import {
  Label,
  Radio,
  RadioGroup,
} from "@heroui/react";
import { useState } from "react";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { FormField, FormSection } from "@/shared/ui/form-fields";
import { HexColorPicker } from "@/shared/ui/hex-color-picker";

import { changeAircraftTime, timeGroups, type AircraftSpec, type Fields } from "../models/aircraft-data";

const labelClass = "text-sm font-medium text-foreground";

export function SchedulingColorField({ initial }: { initial?: string }) {
  return <HexColorPicker label="Scheduling color" name="schedulingColor" defaultColor={initial ?? "#000000"} />;
}

export function MaintenanceDueDateField({ initial }: { initial?: string }) {
  return <RecordDateField label="Next maintenance due date" name="nextMaintenanceDate" initial={initial} />;
}

export function LogbookNumberFields({ label, name, isDisabled, initial }: { initial?: Fields; label: string; name: string; isDisabled: boolean }) {
  const [prefix, setPrefix] = useState(initial?.[name + "Prefix"] ?? "LOG");
  const [number, setNumber] = useState(initial?.[name + "Number"] ?? "1");
  const preview = `${prefix.trim().toUpperCase()}-${number.padStart(5, "0")}`;

  return (
    <fieldset disabled={isDisabled} className="min-w-0 space-y-3 rounded-lg border border-border px-3 pt-2 pb-3 sm:px-4">
      <legend className="px-1 text-sm font-semibold text-foreground">{label}</legend>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3">
        <FormField label="Prefix" name={`${name}Prefix`} value={prefix} onChange={setPrefix} isRequired />
        <FormField label="Starting number" name={`${name}Number`} type="number" min={1} value={number} onChange={setNumber} isRequired />
      </div>
      <p className="text-xs text-muted">First entry <span className="ml-1 font-mono text-foreground">{preview}</span></p>
    </fieldset>
  );
}

const timeFormats = ["HH:MM", "Decimals"];
export function AircraftTimeFields({ spec, initial }: { spec: AircraftSpec; initial?: Fields }) {
  const [format, setFormat] = useState(initial?.timeFormat ?? "HH:MM");
  const useDecimals = format === "Decimals";
  const [times, setTimes] = useState<Fields>(initial ?? {});

  function timeInput(name: string, unit: "Hours" | "Minutes" | "DecimalHours") {
    const key = name + unit;
    return {
      value: times[key] ?? "0",
      onChange(value: string) {
        setTimes(previous => changeAircraftTime(previous, name, unit, value));
      },
    };
  }

  return (
    <FormSection title="Aircraft time and cycles">
      <RadioGroup aria-label="Time format" name="timeFormat" value={format} onChange={setFormat} isRequired>
        <Label className={labelClass}>Time format</Label>
        <div className="flex flex-wrap gap-4">
          {timeFormats.map((value) => (
            <Radio key={value} value={value}>
              <Radio.Content>
                <Radio.Control><Radio.Indicator /></Radio.Control>
                {value}
              </Radio.Content>
            </Radio>
          ))}
        </div>
      </RadioGroup>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {timeGroups(spec).map(({ name, title, countLabel }) => (
          <fieldset disabled={Boolean(initial)} key={name} className="min-w-0 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-medium text-foreground">{title}</legend>
            {times[name + "TimeSource"] && times[name + "TimeSource"] !== format && (
              <>
                <input type="hidden" name={name + "TimeSource"} value={times[name + "TimeSource"]} />
                {useDecimals ? (
                  <>
                    <input type="hidden" name={name + "Hours"} value={times[name + "Hours"] ?? "0"} />
                    <input type="hidden" name={name + "Minutes"} value={times[name + "Minutes"] ?? "0"} />
                  </>
                ) : <input type="hidden" name={name + "DecimalHours"} value={times[name + "DecimalHours"]} />}
              </>
            )}
            <div className="grid gap-3">
              <div hidden={useDecimals}>
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="Hours" name={`${name}Hours`} type="number" min={0} isDisabled={useDecimals} {...timeInput(name, "Hours")} />
                  <FormField label="Minutes" name={`${name}Minutes`} type="number" min={0} max={59} isDisabled={useDecimals} {...timeInput(name, "Minutes")} />
                </div>
              </div>
              <div hidden={!useDecimals}>
                <FormField label="Total hours" name={`${name}DecimalHours`} type="number" min={0} step={0.01} isDisabled={!useDecimals} {...timeInput(name, "DecimalHours")} />
              </div>
              <FormField label={countLabel} name={`${name}Cycles`} type="number" min={0} defaultValue={initial?.[name + "Cycles"] ?? ""} />
            </div>
          </fieldset>
        ))}
      </div>
    </FormSection>
  );
}
