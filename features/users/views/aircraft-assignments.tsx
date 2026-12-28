import { Button, Checkbox, Label, SearchField } from "@heroui/react";
import { useState } from "react";
import type { DirectoryAircraft } from "../models/directory";

type Props = {
  fleet: DirectoryAircraft[];
  roleName: "Pilot" | "Technician";
  needsOrganization?: boolean;
  selected: string[];
  change: (ids: string[]) => void;
};

export function AircraftAssignments({ roleName, fleet, needsOrganization, selected, change }: Props) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const matches = fleet.filter(plane =>
    [plane.registration, plane.type, plane.ownerName].some(value => value.toLowerCase().includes(term)),
  );
  const ids = new Set(selected);
  const all = matches.every(plane => ids.has(plane.id));

  function toggle(planes: DirectoryAircraft[], checked: boolean) {
    const next = new Set(selected);
    for (const plane of planes) {
      if (checked) next.add(plane.id);
      else next.delete(plane.id);
    }
    change([...next]);
  }

  return (
    <fieldset className="grid min-w-0 gap-2 border-t border-separator pt-2">
      <legend className="pr-2 text-sm font-medium">{roleName} aircraft</legend>
      {needsOrganization || !fleet.length ? (
        <p className="text-sm text-muted" role="status">
          {needsOrganization ? "Choose an organization to see its aircraft." :
            roleName === "Pilot" ? "No aircraft in this fleet match the selected type ratings." : "No aircraft in this account."}
        </p>
      ) : (
        <>
          <p className="text-sm text-muted">
            {roleName === "Pilot"
              ? "This pilot can be selected for new flights only on assigned aircraft. Saved flights keep their crew."
              : "This technician can perform maintenance actions only on assigned aircraft. Pilot assignments are separate."}
          </p>
          <SearchField variant="secondary" value={search} onChange={setSearch}>
            <Label className="sr-only">Search {roleName.toLowerCase()} aircraft</Label>
            <SearchField.Group className="rounded-field border border-border bg-field shadow-none">
              <SearchField.SearchIcon />
              <SearchField.Input className="min-w-0 flex-1" placeholder="Search by registration, type or owner" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <div className="flex min-h-8 items-center justify-between gap-2">
            <span role="status" className="text-xs text-muted">{selected.length} of {fleet.length} assigned</span>
            {!!matches.length && (
              <Button type="button" size="sm" variant="ghost" onPress={() => toggle(matches, !all)}>
                {term ? (all ? "Clear matches" : "Assign matches") : (all ? "Clear all" : "Assign all")}
              </Button>
            )}
          </div>
          <div className="grid max-h-48 min-w-0 gap-1 overflow-y-auto rounded-[9px] border border-border p-1.5">
            {matches.map(plane => (
              <Checkbox key={plane.id} isSelected={ids.has(plane.id)} onChange={checked => toggle([plane], checked)}
                className="w-full rounded-md p-2 hover:bg-default/50">
                <Checkbox.Content className="w-full min-w-0 gap-2">
                  <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 wrap-anywhere">
                    <span className="text-sm font-medium">{plane.registration}</span>
                    <span className="text-xs text-muted">{plane.type} · {plane.ownerName}</span>
                  </span>
                </Checkbox.Content>
              </Checkbox>
            ))}
            {!matches.length && <p role="status" className="p-2 text-sm text-muted">No matching aircraft.</p>}
          </div>
        </>
      )}
    </fieldset>
  );
}
