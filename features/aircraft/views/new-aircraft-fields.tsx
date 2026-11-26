"use client";

import {
  Calendar,
  Card,
  DateField,
  DatePicker,
  FieldError,
  Input,
  Label,
  ListBox,
  Radio,
  RadioGroup,
  Select,
  TextField,
} from "@heroui/react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { I18nProvider } from "react-aria/I18nProvider";
import { HexColorPicker } from "@/shared/ui/hex-color-picker";

const inputClass = "min-w-0 rounded-field border border-border bg-field";
const labelClass = "text-sm font-medium text-foreground";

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
        className={`${inputClass} w-full`}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
      />
      <FieldError />
    </TextField>
  );
}

type AircraftSelectProps = Pick<
  ComponentProps<typeof Select<object, "single">>,
  "name" | "defaultValue" | "isRequired" | "value" | "onChange"
> & {
  label: string;
  options: readonly string[];
};

export function AircraftSelect({ label, options, ...props }: AircraftSelectProps) {
  return (
    <Select {...props} placeholder="Select an option">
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

export function SchedulingColorField() {
  return <HexColorPicker label="Scheduling color" name="schedulingColor" defaultColor="#000000" />;
}

export function MaintenanceDueDateField() {
  return (
    <I18nProvider locale="en-US">
      <DatePicker name="nextMaintenanceDate" className="min-w-0" shouldForceLeadingZeros>
        <Label className={labelClass}>Next maintenance due date</Label>
        <DateField.Group fullWidth className="rounded-field border border-border bg-field">
          <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
          <DateField.Suffix>
            <DatePicker.Trigger>
              <DatePicker.TriggerIndicator className="text-muted" />
            </DatePicker.Trigger>
          </DateField.Suffix>
        </DateField.Group>
        <FieldError />
        <DatePicker.Popover className="rounded-xl border border-border bg-surface">
          <Calendar aria-label="Maintenance due date">
            <Calendar.Header>
              <Calendar.YearPickerTrigger>
                <Calendar.YearPickerTriggerHeading />
                <Calendar.YearPickerTriggerIndicator />
              </Calendar.YearPickerTrigger>
              <Calendar.NavButton slot="previous" />
              <Calendar.NavButton slot="next" />
            </Calendar.Header>
            <Calendar.Grid>
              <Calendar.GridHeader>
                {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
              </Calendar.GridHeader>
              <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
            </Calendar.Grid>
            <Calendar.YearPickerGrid>
              <Calendar.YearPickerGridBody>
                {({ year }) => <Calendar.YearPickerCell year={year} />}
              </Calendar.YearPickerGridBody>
            </Calendar.YearPickerGrid>
          </Calendar>
        </DatePicker.Popover>
      </DatePicker>
    </I18nProvider>
  );
}

export function AircraftFormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-0 rounded-xl border border-border p-0 shadow-none">
      <Card.Header className="border-b border-border px-4 py-3.5 sm:px-5">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </Card.Header>
      <Card.Content className="px-4 py-4 sm:px-5 sm:py-5">{children}</Card.Content>
    </Card>
  );
}

export function LogbookNumberFields({ label, name, isDisabled }: { label: string; name: string; isDisabled: boolean }) {
  const [prefix, setPrefix] = useState("LOG");
  const [number, setNumber] = useState("1");
  const preview = `${prefix.trim().toUpperCase()}-${number.padStart(5, "0")}`;

  return (
    <fieldset disabled={isDisabled} className="min-w-0 space-y-3 rounded-lg border border-border px-3 pt-2 pb-3 sm:px-4">
      <legend className="px-1 text-sm font-semibold text-foreground">{label}</legend>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3">
        <AircraftField label="Prefix" name={`${name}Prefix`} value={prefix} onChange={setPrefix} isRequired />
        <AircraftField label="Starting number" name={`${name}Number`} type="number" min={1} value={number} onChange={setNumber} isRequired />
      </div>
      <p className="text-xs text-muted">First entry <span className="ml-1 font-mono text-foreground">{preview}</span></p>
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
                <Radio.Control className="border border-border"><Radio.Indicator /></Radio.Control>
                {value}
              </Radio.Content>
            </Radio>
          ))}
        </div>
      </RadioGroup>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {timeGroups.map(({ name, title, countLabel }) => (
          <fieldset key={name} className="min-w-0 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-medium text-foreground">{title}</legend>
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
