"use client";

import { FieldError, Label, ListBox, SearchField } from "@heroui/react";
import { Plane } from "lucide-react";
import { useRef, useState } from "react";
import { SelectionOption } from "@/shared/ui/selection-option";

export function AircraftTypeSearch({
  aircraftTypes,
  query,
  onQueryChange,
  onAddRating,
  suggestions = [],
}: {
  aircraftTypes: readonly string[];
  query: string;
  onQueryChange: (query: string) => void;
  onAddRating?: (type: string) => void;
  suggestions?: readonly string[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [showResults, setShowResults] = useState(false);
  const code = query.trim().toUpperCase();
  const isCatalogType = aircraftTypes.includes(code);
  const matches = code ? aircraftTypes.filter((type) => type.includes(code)) : suggestions;
  const label = onAddRating ? "Aircraft type ratings" : "Aircraft type";

  function selectType(type: string) {
    inputRef.current?.focus();
    if (onAddRating) onAddRating(type);
    onQueryChange(onAddRating ? "" : type);
    setShowResults(false);
  }

  function focusResults() {
    resultsRef.current?.querySelector<HTMLElement>('[role="option"]')?.focus();
  }

  function confirmType() {
    if (isCatalogType) selectType(code);
    else if (matches.length === 1 && code) selectType(matches[0]);
    else focusResults();
  }

  return (
    <div
      className="relative min-w-0"
      onKeyDownCapture={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape" && showResults && (code || matches.length)) {
          event.preventDefault();
          event.stopPropagation();
          inputRef.current?.focus();
          setShowResults(false);
        } else if (event.target === inputRef.current) {
          if (event.key === "ArrowDown" && resultsRef.current) {
            event.preventDefault();
            event.stopPropagation();
            focusResults();
          } else if (event.key === "Enter" && onAddRating) {
            event.preventDefault();
            event.stopPropagation();
            confirmType();
          }
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setShowResults(false);
      }}
    >
      <SearchField
        name={onAddRating ? undefined : "type"}
        variant="secondary"
        value={query}
        isRequired={!onAddRating}
        isInvalid={onAddRating ? (!code ? false : undefined) : (isCatalogType ? false : undefined)}
        validate={(value) => {
          const code = value.trim().toUpperCase();
          if (onAddRating) return code ? "Select a rating from the list or clear the search." : null;
          if (!code) return "Aircraft type is required.";
          return aircraftTypes.includes(code) ? null : "Select an aircraft type from the catalog.";
        }}
        onChange={(value) => {
          onQueryChange(value);
          setShowResults(true);
        }}
        onSubmit={confirmType}
      >
        <Label className="text-sm font-medium text-foreground">{label}{onAddRating && " (required)"}</Label>
        <SearchField.Group className="rounded-field border border-border bg-field shadow-none">
          <SearchField.SearchIcon />
          <SearchField.Input
            ref={inputRef}
            className="min-w-0 flex-1"
            placeholder={onAddRating ? "Search the catalog to add a rating" : "Search aircraft types..."}
            onFocus={() => setShowResults(true)}
          />
          <SearchField.ClearButton />
        </SearchField.Group>
        {/* A validation message on blur would move the list during a pointer click. */}
        {(!showResults || !matches.length) && <FieldError />}
      </SearchField>
      {showResults && (code || matches.length > 0) && (
        <div className="suggestion-popover absolute top-full left-0 z-20 mt-1 w-full">
          {matches.length ? (
            <ListBox
              ref={resultsRef}
              aria-label="Matching aircraft types"
              selectionMode={onAddRating ? "none" : "single"}
              selectedKeys={!onAddRating && isCatalogType ? [code] : []}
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
