"use client";

import { FieldError, Label, ListBox, SearchField } from "@heroui/react";
import { useRef, useState } from "react";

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
        <Label className="text-sm font-medium text-neutral-800">Aircraft type</Label>
        <SearchField.Group className="rounded-lg border border-neutral-200 bg-surface">
          <SearchField.SearchIcon />
          <SearchField.Input
            ref={inputRef}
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
        <FieldError />
      </SearchField>
      {showResults && code && (
        <div
          className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-border bg-surface"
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
              className="max-h-56 overflow-y-auto"
              onAction={(key) => selectType(String(key))}
            >
              {matches.map((type) => (
                <ListBox.Item key={type} id={type} textValue={type}>{type}</ListBox.Item>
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
