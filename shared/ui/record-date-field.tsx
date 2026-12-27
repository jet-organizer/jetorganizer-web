"use client";

import { Calendar, DateField, DatePicker, FieldError, Label } from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { I18nProvider } from "react-aria/I18nProvider";

export function RecordDateField({ label, name, initial, onChange, required = false }: {
  label: string;
  name: string;
  initial?: string;
  required?: boolean;
  onChange?: (value: string) => void;
}) {
  return (
    <I18nProvider locale="en-US">
      <DatePicker aria-label={label} name={name} isRequired={required}
        onChange={(date) => onChange?.(date?.toString() ?? "")}
        defaultValue={initial ? parseDate(initial) : undefined} className="min-w-0" shouldForceLeadingZeros>
        <Label className="text-sm font-medium text-foreground">{label}</Label>
        <DateField.Group fullWidth className="rounded-field border border-border bg-field shadow-none">
          <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
          <DateField.Suffix>
            <DatePicker.Trigger>
              <DatePicker.TriggerIndicator className="text-muted" />
            </DatePicker.Trigger>
          </DateField.Suffix>
        </DateField.Group>
        <FieldError />
        <DatePicker.Popover>
          <Calendar aria-label={label}>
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
