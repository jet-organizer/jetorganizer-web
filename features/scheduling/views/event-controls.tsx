import { Button, Disclosure } from "@heroui/react";
import { useState, type ReactNode } from "react";

export function Choices<T extends string>({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: readonly T[];
  value: T;
  change: (option: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 gap-0.5 rounded-[10px] bg-default/60 p-0.5">
      {options.map((option) => (
        <Button
          key={option}
          size="sm"
          variant="ghost"
          aria-pressed={value === option}
          onPress={() => change(option)}
          className={`min-w-0 flex-auto rounded-lg border px-2.5 text-[13px] ${
            value === option
              ? "border-border bg-surface text-foreground"
              : "border-transparent text-(--home-secondary)"
          }`}
        >
          {option}
        </Button>
      ))}
    </div>
  );
}

export function Section({
  title,
  summary,
  children,
  initial = false,
  invalid = false,
  nested = false,
}: {
  title: ReactNode;
  summary?: ReactNode;
  children: ReactNode;
  initial?: boolean;
  invalid?: boolean;
  nested?: boolean;
}) {
  const [open, setOpen] = useState(initial || invalid);
  const [wasInvalid, setWasInvalid] = useState(invalid);
  if (wasInvalid !== invalid) {
    setWasInvalid(invalid);
    if (invalid) setOpen(true);
  }
  return (
    <Disclosure
      isExpanded={open || invalid}
      onExpandedChange={setOpen}
      className={nested ? "min-w-0 border-t border-separator" : "min-w-0 rounded-[10px] border border-border"}
    >
      <Disclosure.Heading>
        <Disclosure.Trigger
          className={`flex! w-full items-center gap-2 rounded-lg py-3 text-left text-[13px] hover:bg-default/30 ${nested ? "px-1" : "px-3.5"}`}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">{title}</span>
            <span
              className={`max-w-full truncate text-xs font-normal ${invalid ? "text-danger" : "text-(--home-secondary)"}`}
            >
              {summary}
            </span>
          </span>
          <Disclosure.Indicator />
        </Disclosure.Trigger>
      </Disclosure.Heading>
      <Disclosure.Content>
        <Disclosure.Body className={`grid min-w-0 gap-3 pt-1 pb-3 ${nested ? "px-1" : "px-3.5"}`}>
          {children}
        </Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" data-event-error className="text-xs text-danger">
      {children}
    </p>
  );
}
