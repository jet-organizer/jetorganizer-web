"use client";

import { Card, FieldError, Input, Label, ListBox, Select, TextField } from "@heroui/react";
import type { ComponentProps, ReactNode } from "react";

const inputClass = "min-w-0 rounded-field border border-border bg-field";
const labelClass = "text-sm font-medium text-foreground";

type FormFieldProps = Pick<
  ComponentProps<typeof TextField>,
  "name" | "type" | "isRequired" | "isDisabled" | "isReadOnly" | "defaultValue" | "value" | "onChange"
> & {
  label: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
};

export function FormField({ label, placeholder, min, max, step, ...props }: FormFieldProps) {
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

type FormSelectProps = Pick<
  ComponentProps<typeof Select<object, "single">>,
  "name" | "defaultValue" | "isRequired" | "value" | "onChange"
> & {
  label: string;
  options: readonly string[];
  optionLabels?: Readonly<Record<string, string>>;
};

export function FormSelect({ label, options, optionLabels, ...props }: FormSelectProps) {
  return (
    <Select {...props} placeholder="Select an option">
      <Label className={labelClass}>{label}</Label>
      <Select.Trigger className={`${inputClass} w-full`}>
        <Select.Value className={optionLabels ? "min-w-0 whitespace-normal" : undefined} />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover className={optionLabels ? "w-(--trigger-width)" : undefined}>
        <ListBox>
          {options.map((option) => {
            const text = optionLabels?.[option] ?? option;
            return (
              <ListBox.Item key={option} id={option} textValue={text} className={optionLabels ? "whitespace-normal" : undefined}>
                {text}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            );
          })}
        </ListBox>
      </Select.Popover>
      <FieldError />
    </Select>
  );
}

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-0 rounded-xl border border-border p-0 shadow-none">
      <Card.Header className="border-b border-border px-4 py-3.5 sm:px-5">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </Card.Header>
      <Card.Content className="px-4 py-4 sm:px-5 sm:py-5">{children}</Card.Content>
    </Card>
  );
}
