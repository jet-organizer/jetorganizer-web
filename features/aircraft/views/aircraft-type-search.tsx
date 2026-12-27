"use client";

import { FieldError, Label, ListBox, SearchField } from "@heroui/react";
import { Plane } from "lucide-react";
import { useRef, useState } from "react";
import { SelectionOption } from "@/shared/ui/selection-option";

export function AircraftTypeSearch({
  aircraftTypes,
  query,
  onQueryChange,
}: {
  aircraftTypes: readonly string[];
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [showResults, setShowResults] = useState(false);
  const code = query.trim().toUpperCase();
  const isCatalogType = aircraftTypes.includes(code);
  const matches = code ? aircraftTypes.filter((type) => type.includes(code)) : [];

  function selectType(type: string) {
    inputRef.current?.focus();
    onQueryChange(type);
    setShowResults(false);
  }

  return (
    <div
      className="relative min-w-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setShowResults(false);
      }}
    >
      <SearchField
        name="type"
        aria-label="Aircraft type"
        variant="secondary"
        value={query}
        isRequired
        isInvalid={isCatalogType ? false : undefined}
        validate={(value) => {
          const code = value.trim().toUpperCase();
          if (!code) return "Aircraft type is required.";
          return aircraftTypes.includes(code) ? null : "Select an aircraft type from the catalog.";
        }}
        onChange={(value) => {
          onQueryChange(value);
          setShowResults(true);
        }}
        onSubmit={() => {
          if (isCatalogType) selectType(code);
          else if (matches.length === 1) selectType(matches[0]);
          else resultsRef.current?.focus();
        }}
      >
        <Label className="text-sm font-medium text-foreground">Aircraft type</Label>
        <SearchField.Group className="rounded-field border border-border bg-field">
          <SearchField.SearchIcon />
          <SearchField.Input
            ref={inputRef}
            className="min-w-0 flex-1"
            placeholder="Search aircraft types..."
            onFocus={() => setShowResults(true)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && resultsRef.current) {
                event.preventDefault();
                resultsRef.current.focus();
              }
            }}
          />
          <SearchField.ClearButton />
        </SearchField.Group>
        {/* A validation message on blur would move the list during a pointer click. */}
        {(!showResults || !matches.length) && <FieldError />}
      </SearchField>
      {showResults && code && (
        <div
          className="suggestion-popover absolute top-full left-0 z-20 mt-1 w-full"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              inputRef.current?.focus();
              setShowResults(false);
            }
          }}
        >
          {matches.length ? (
            <ListBox
              ref={resultsRef}
              aria-label="Matching aircraft types"
              selectionMode="single"
              selectedKeys={isCatalogType ? [code] : []}
              className="max-h-56 overflow-y-auto"
              onAction={(key) => selectType(String(key))}
            >
              {matches.map((type) => (
                <ListBox.Item key={type} id={type} textValue={type}>
                  <SelectionOption icon={Plane}>{type}</SelectionOption>
                </ListBox.Item>
              ))}
            </ListBox>
          ) : (
            <p role="status" className="px-3 py-2 text-sm text-muted">No matching aircraft types.</p>
          )}
        </div>
      )}
    </div>
  );
}
