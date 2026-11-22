"use client";

import {
  Calendar,
  Card,
  ColorArea,
  ColorField,
  ColorPicker,
  ColorSlider,
  ColorSwatch,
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
  parseColor,
} from "@heroui/react";
import { ChevronDown } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { I18nProvider } from "react-aria/I18nProvider";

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
  const label = "Scheduling color";
  const [color, setColor] = useState(() => parseColor("#000000"));
  const hex = color.toString("hex").toUpperCase();

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span aria-hidden="true" className={labelClass}>{label}</span>
      <input type="hidden" name="schedulingColor" value={hex} />
      <ColorPicker value={color} onChange={setColor}>
        <ColorPicker.Trigger className="h-9 w-full gap-2 rounded-lg border border-neutral-200 bg-surface px-3 text-foreground">
          <Label className="sr-only">{label}</Label>
          <ColorSwatch size="sm" />
          <span className="font-mono text-xs">{hex}</span>
          <ChevronDown aria-hidden="true" size={15} className="ml-auto text-muted" />
        </ColorPicker.Trigger>
        <ColorPicker.Popover className="w-64 gap-3 rounded-xl border border-border bg-surface p-3">
          <ColorArea
            aria-label="Saturation and brightness"
            className="max-w-full"
            colorSpace="hsb"
            xChannel="saturation"
            yChannel="brightness"
          >
            <ColorArea.Thumb />
          </ColorArea>
          <ColorSlider channel="hue" className="gap-1" colorSpace="hsb">
            <Label>Hue</Label>
            <ColorSlider.Output className="text-muted" />
            <ColorSlider.Track>
              <ColorSlider.Thumb />
            </ColorSlider.Track>
          </ColorSlider>
          <ColorField>
            <Label>Hex color</Label>
            <ColorField.Group variant="secondary" className="rounded-lg border border-neutral-200 bg-surface">
              <ColorField.Input className="font-mono" />
            </ColorField.Group>
          </ColorField>
        </ColorPicker.Popover>
      </ColorPicker>
    </div>
  );
}

export function MaintenanceDueDateField() {
  return (
    <I18nProvider locale="en-US">
      <DatePicker name="nextMaintenanceDate" className="min-w-0" shouldForceLeadingZeros>
        <Label className={labelClass}>Next maintenance due date</Label>
        <DateField.Group fullWidth className="rounded-lg border border-neutral-200 bg-surface">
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
    <Card className="gap-0 rounded-xl border border-neutral-200 bg-white p-0 shadow-none">
      <Card.Header className="border-b border-neutral-200 px-4 py-3.5 sm:px-5">
        <h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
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
    <fieldset disabled={isDisabled} className="min-w-0 space-y-3 rounded-lg border border-neutral-200 px-3 pt-2 pb-3 sm:px-4">
      <legend className="px-1 text-sm font-semibold text-neutral-900">{label}</legend>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3">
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
