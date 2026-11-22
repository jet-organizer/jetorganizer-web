"use client";

import { Card, FieldError, Input, Label, Radio, RadioGroup, Select, ListBox, TextField } from "@heroui/react";
import { useState, type ComponentProps, type ReactNode } from "react";

const inputClass = "min-w-0 rounded-lg border border-neutral-200 bg-white";
const labelClass = "text-sm font-medium text-neutral-800";

type AircraftFieldProps = Pick<
  ComponentProps<typeof TextField>,
  "name" | "type" | "isRequired" | "isDisabled" | "isReadOnly" | "defaultValue" | "value" | "onChange"
> & {
  label: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
};

export function AircraftField({ label, placeholder, min, max, step, ...props }: AircraftFieldProps) {
  return (
    <TextField
      {...props}
      className="min-w-0"
      validate={props.isRequired ? (value) => value.trim() ? null : `${label} is required.` : undefined}
    >
      <Label className={labelClass}>{label}</Label>
      <Input
        className={`${inputClass} ${props.type === "color" ? "h-9 w-16 cursor-pointer px-1.5 py-1" : "w-full"}`}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
      />
      <FieldError />
    </TextField>
  );
}

export function AircraftSelect({
  label, name, options, defaultValue, isRequired,
}: {
  label: string;
  name: string;
  options: readonly string[];
  defaultValue?: string;
  isRequired?: boolean;
}) {
  return (
    <Select name={name} defaultValue={defaultValue} placeholder="Select an option" isRequired={isRequired}>
      <Label className={labelClass}>{label}</Label>
      <Select.Trigger className={`${inputClass} w-full`}>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((option) => (
            <ListBox.Item key={option} id={option} textValue={option}>
              {option}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
      <FieldError />
    </Select>
  );
}

export function AircraftFormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-0 rounded-xl border border-neutral-200 bg-white p-0 shadow-none">
      <Card.Header className="border-b border-neutral-200 px-4 py-3.5 sm:px-5">
        <h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
      </Card.Header>
      <Card.Content className="px-4 py-4 sm:px-5 sm:py-5">{children}</Card.Content>
    </Card>
  );
}

export function LogbookNumberFields({ label, name }: { label: string; name: string }) {
  const [prefix, setPrefix] = useState("LOG");
  const [number, setNumber] = useState("1");
  const preview = `${prefix.trim().toUpperCase()}-${number.padStart(5, "0")}`;

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className={labelClass}>{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        <AircraftField label="Prefix" name={`${name}Prefix`} value={prefix} onChange={setPrefix} isRequired />
        <AircraftField label="Starting number" name={`${name}Number`} type="number" min={1} value={number} onChange={setNumber} isRequired />
      </div>
      <p className="text-xs text-neutral-600">First entry <span className="ml-1 font-mono text-neutral-800">{preview}</span></p>
    </fieldset>
  );
}

const timeFormats = ["HH:MM", "Decimals"];
const timeGroups = [
  { name: "airframe", title: "Airframe", countLabel: "Total landings" },
  { name: "engine1", title: "Engine 1", countLabel: "Engine 1 cycles" },
  { name: "apu", title: "APU", countLabel: "APU cycles" },
] as const;

export function AircraftTimeFields() {
  const [format, setFormat] = useState("HH:MM");
  const useDecimals = format === "Decimals";

  return (
    <AircraftFormSection title="Aircraft time and cycles">
      <RadioGroup name="timeFormat" value={format} onChange={setFormat} isRequired>
        <Label className={labelClass}>Time format</Label>
        <div className="flex flex-wrap gap-4">
          {timeFormats.map((value) => (
            <Radio key={value} value={value}>
              <Radio.Content>
                <Radio.Control className="border border-neutral-300"><Radio.Indicator /></Radio.Control>
                {value}
              </Radio.Content>
            </Radio>
          ))}
        </div>
      </RadioGroup>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {timeGroups.map(({ name, title, countLabel }) => (
          <fieldset key={name} className="min-w-0 rounded-lg border border-neutral-200 p-3">
            <legend className="px-1 text-sm font-medium text-neutral-800">{title}</legend>
            <div className="grid gap-3">
              <div hidden={useDecimals}>
                <div className="grid grid-cols-2 gap-2">
                  <AircraftField label="Hours" name={`${name}Hours`} type="number" min={0} defaultValue="0" isDisabled={useDecimals} />
                  <AircraftField label="Minutes" name={`${name}Minutes`} type="number" min={0} max={59} defaultValue="0" isDisabled={useDecimals} />
                </div>
              </div>
              <div hidden={!useDecimals}>
                <AircraftField label="Total hours" name={`${name}DecimalHours`} type="number" min={0} step={0.01} defaultValue="0" isDisabled={!useDecimals} />
              </div>
              <AircraftField label={countLabel} name={`${name}Cycles`} type="number" min={0} />
            </div>
          </fieldset>
        ))}
      </div>
    </AircraftFormSection>
  );
}
