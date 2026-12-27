export type AircraftStatus = "Active" | "Inactive";

export type Aircraft = {
  id: string;
  revision?: string;
  owner: string;
  registration: string;
  type: string;
  status: AircraftStatus;
  hasScheduledMaintenance: boolean;
};

export const sampleAircraft: readonly Aircraft[] = [
  { id: "1", owner: "Fernando Ramos", registration: "A320-1", type: "A320", status: "Active", hasScheduledMaintenance: false },
  { id: "2", owner: "Fernando Ramos", registration: "AM1000", type: "F900", status: "Active", hasScheduledMaintenance: false },
  { id: "3", owner: "Fernando Ramos", registration: "AM900", type: "AT45", status: "Active", hasScheduledMaintenance: false },
];
