"use client";

import { Card, FieldError, Input, Label, Link, ListBox, Select, TextField } from "@heroui/react";
import { ChevronRight, List, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { SelectionOption } from "./selection-option";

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
      aria-label={label}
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
  "name" | "defaultValue" | "isRequired" | "isDisabled" | "value" | "onChange"
> & {
  label: string;
  icon?: LucideIcon;
  options: readonly string[];
  optionLabels?: Readonly<Record<string, string>>;
};

export function FormSelect({ label, icon = List, options, optionLabels, ...props }: FormSelectProps) {
  return (
    <Select {...props} aria-label={label} placeholder="Select an option">
      <Label className={labelClass}>{label}</Label>
      <Select.Trigger className={`${inputClass} w-full`}>
        <Select.Value className="min-w-0 whitespace-normal">
          {({ selectedText, isPlaceholder }) => isPlaceholder ? "Select an option" : selectedText}
        </Select.Value>
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover placement="bottom start">
        <ListBox>
          {options.map((option) => {
            const text = optionLabels?.[option] ?? option;
            return (
              <ListBox.Item key={option} id={option} textValue={text}>
                <SelectionOption icon={icon}>{text}</SelectionOption>
              </ListBox.Item>
            );
          })}
        </ListBox>
      </Select.Popover>
      <FieldError />
    </Select>
  );
}

export function RecordFormHeader({ id, title, parent, href }: {
  id: string;
  title: string;
  parent: string;
  href: string;
}) {
  return (
    <header className="record-form-width mb-5">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2">
        <Link href={href} className="rounded text-[13.5px] text-(--home-secondary)">{parent}</Link>
        <ChevronRight aria-hidden="true" size={14} className="text-muted" />
        <h1 id={id} className="text-xl leading-7 font-medium tracking-[-0.01em]">{title}</h1>
      </nav>
    </header>
  );
}

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="min-w-0 gap-0 rounded-[9px] border border-border p-0 shadow-none">
      <Card.Header className="rounded-t-[8px] border-b border-separator bg-(--sidebar-background) px-4 py-3 sm:px-5">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
      </Card.Header>
      <Card.Content className="px-4 py-4 sm:px-5 sm:py-5">{children}</Card.Content>
    </Card>
  );
}
