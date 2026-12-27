"use client";

import { ComboBox, Input, Label, ListBox } from "@heroui/react";
import { Search, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { SelectionOption } from "@/shared/ui/selection-option";
import { findPassengers } from "../models/actions";
import type { Contact } from "../models/calendar";

const sampleContacts: Contact[] = [
  { first: "Alex", middle: "", last: "Taylor", email: "alex@example.com" },
  { first: "Casey", middle: "", last: "Davis", email: "casey@example.com" },
];

function label(p: Contact) {
  return [p.first, p.middle, p.last, p.email].filter(Boolean).join(" ");
}

export function PassengerSearch({
  preview,
  plane,
  exclude,
  add,
  create,
}: {
  preview: boolean;
  plane: string;
  exclude: string[];
  create: (email: string) => void;
  add: (p: Contact) => void;
}) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<{ term: string; contacts: Contact[]; failed: boolean }>();
  const term = input.trim();
  useEffect(() => {
    if (term.length < 3) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const contacts = preview
          ? sampleContacts.filter(p => label(p).toLowerCase().includes(term.toLowerCase()))
          : await findPassengers(plane, term);
        if (active) setResult({ term, contacts, failed: false });
      } catch {
        if (active) setResult({ term, contacts: [], failed: true });
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term, plane, preview]);
  const current = result?.term === term ? result : null;
  const matches = current?.contacts.filter((p) => !exclude.includes(p.email.toLowerCase())) ?? [];
  const canCreate =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(term) &&
    !exclude.includes(term.toLowerCase()) &&
    !matches.some((p) => p.email.toLowerCase() === term.toLowerCase());
  const results = canCreate ? [...matches, { email: term, first: "", middle: "", last: "" }] : matches;
  return (
    <ComboBox
      aria-label="Find a passenger"
      allowsEmptyCollection
      items={results}
      inputValue={input}
      onInputChange={setInput}
      selectedKey={null}
      onSelectionChange={(key) => {
        const selected = matches.find((p) => p.email === key);
        if (!selected && canCreate && key === term) create(term);
        if (selected) {
          add(selected);
          setInput("");
        }
      }}
    >
      <Label className="text-sm font-medium">Find a passenger</Label>
      <ComboBox.InputGroup className="relative">
        <Search size={16} aria-hidden className="pointer-events-none absolute start-3 text-muted" />
        <Input
          className="w-full min-w-0 rounded-field border border-border bg-field ps-9 shadow-none"
          placeholder={preview ? "Try Alex or Casey..." : "Search previous flights by name or email..."}
          maxLength={100}
        />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover placement="bottom start">
        <ListBox<Contact>
          className="max-h-56 overflow-y-auto"
          renderEmptyState={() => (
            <p role="status" className="p-2 text-sm text-muted">
              {term.length < 3
                ? "Enter at least 3 characters."
                : !current
                  ? "Searching passengers..."
                  : current.failed
                    ? "Search unavailable."
                    : "No matching passengers."}
            </p>
          )}
        >
          {(p) => (
            <ListBox.Item id={p.email} textValue={label(p)}>
              <SelectionOption icon={UserRound}>
                {canCreate && p.email === term ? "Add new passenger · " + term : label(p)}
              </SelectionOption>
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}
