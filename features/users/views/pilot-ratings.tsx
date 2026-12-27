import { Tag, TagGroup } from "@heroui/react";
import { useState } from "react";
import { AircraftTypeSearch } from "@/features/aircraft/views/aircraft-type-search";
import type { DirectoryAircraft } from "../models/directory";

type Props = {
  catalog: string[];
  fleet: DirectoryAircraft[];
  ratings: string[];
  change: (ratings: string[]) => void;
};

export function PilotRatings({ catalog, fleet, ratings, change }: Props) {
  const [query, setQuery] = useState("");
  const available = catalog.filter(type => !ratings.includes(type));
  const fleetTypes = new Set(fleet.map(plane => plane.type));
  return (
    <div className="grid min-w-0 gap-2 border-t border-separator pt-3">
      <AircraftTypeSearch aircraftTypes={available} query={query} onQueryChange={setQuery}
        suggestions={available.filter(type => fleetTypes.has(type))}
        onAddRating={type => change([...ratings, type])} />
      {ratings.length ? (
        <TagGroup aria-label="Selected type ratings" onRemove={keys => change(ratings.filter(type => !keys.has(type)))}>
          <TagGroup.List className="flex flex-wrap gap-2">
            {ratings.map(type => (
              <Tag key={type} id={type} textValue={type}>
                {type}
                <Tag.RemoveButton aria-label={`Remove ${type} rating`} />
              </Tag>
            ))}
          </TagGroup.List>
        </TagGroup>
      ) : (
        <p className="text-sm text-muted">Add at least one type rating to see matching aircraft. Assign registrations separately.</p>
      )}
    </div>
  );
}
