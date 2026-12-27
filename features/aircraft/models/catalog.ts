import catalog from "@/docs/aircraft-types.json";
import type { AircraftSpec } from "./aircraft-data";

export const aircraftSpecs = new Map<string, AircraftSpec>(catalog.map(row => [
  row.aircraftType.trim().toUpperCase(),
  { engines: Number(row.enginesCount), apu: row.APU !== "N", piston: row.enginesType === "Piston" },
]));
export const aircraftTypes = [...aircraftSpecs.keys()].sort((a, b) => a.localeCompare(b, "en-US"));
