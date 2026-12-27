"use client";

import { ComboBox, Input, Label, ListBox } from "@heroui/react";
import { MapPin, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { SelectionOption } from "@/shared/ui/selection-option";
import { aircraftPath } from "@/features/dashboard/navigation";
import { airportLabel, maximumAirportQueryLength, minimumAirportQueryLength, type Airport } from "../models/airport";

type SearchResult = { query: string; airports: Airport[]; failed: boolean };

export function HomeBaseSearch({ initial }: { initial?: Airport | null }) {
  return <AirportSearch initial={initial} label="Home base" name="home_base_airport_id" />;
}

export function AirportSearch({ initial, label, name, onChange }: {
  initial?: Airport | null;
  label: string;
  name?: string;
  onChange?: (airport: Airport | null) => void;
}) {
  const [input, setInput] = useState(initial ? airportLabel(initial) : "");
  const [selected, setSelected] = useState<Airport | null>(initial ?? null);
  const [result, setResult] = useState<SearchResult | null>(null);
  const query = input.trim();
  const currentResult = result?.query === query ? result : null;
  const airports = selected ? [selected] : currentResult?.airports ?? [];

  useEffect(() => {
    if (selected || query.length < minimumAirportQueryLength) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`${aircraftPath}/airports?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Airport search failed.");
        const airports: Airport[] = await response.json();
        if (!controller.signal.aborted) setResult({ query, airports, failed: false });
      } catch {
        if (!controller.signal.aborted) setResult({ query, airports: [], failed: true });
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, selected]);

  function emptyMessage() {
    if (query.length < minimumAirportQueryLength) return "Enter at least 3 characters.";
    if (!currentResult) return "Searching airports...";
    return currentResult.failed ? "Airport search is unavailable." : "No matching airports.";
  }

  return (
    <div className="min-w-0">
      {name && <input type="hidden" name="homeBase" value={selected?.ident ?? ""} />}
      <ComboBox
        aria-label={label}
        allowsEmptyCollection
        name={name}
        className="w-full min-w-0"
        items={airports}
        inputValue={input}
        selectedKey={selected?.id ?? null}
        onInputChange={(value) => {
          setInput(value);
          if (selected && value !== airportLabel(selected)) {
            setSelected(null);
            onChange?.(null);
          }
        }}
        onSelectionChange={(id) => {
          const airport = airports.find((match) => match.id === id) ?? null;
          setSelected(airport);
          onChange?.(airport);
          if (airport) setInput(airportLabel(airport));
        }}
      >
        <Label className="text-sm font-medium text-foreground">{label}</Label>
        <ComboBox.InputGroup className="relative">
          <Search aria-hidden="true" size={16} className="pointer-events-none absolute start-3 text-muted" />
          <Input
            className="w-full min-w-0 rounded-field border border-border bg-field ps-9"
            placeholder="Search by code, airport, or city..."
            maxLength={maximumAirportQueryLength}
          />
          <ComboBox.Trigger />
        </ComboBox.InputGroup>
        <ComboBox.Popover placement="bottom start">
          <ListBox<Airport>
            className="max-h-64 overflow-y-auto"
            renderEmptyState={() => <p role="status" className="px-2 py-2 text-sm text-muted">{emptyMessage()}</p>}
          >
            {(airport) => (
              <ListBox.Item id={airport.id} textValue={airportLabel(airport)}>
                <SelectionOption icon={MapPin}>{airportLabel(airport)}</SelectionOption>
              </ListBox.Item>
            )}
          </ListBox>
        </ComboBox.Popover>
      </ComboBox>
    </div>
  );
}
