import type { CountKey } from "@/features/users/models/pilot-activity";

export type Operation = "create" | "edit" | "delete";
export type Logbook = Record<CountKey, number | null> & {
  event_id: string;
  route_key: string;
  revision: string;
  registration: string;
  aircraft_type: string;
  scheduled: string;
  timing: string;
  origin: string;
  destination: string;
  pilots: string[];
  member: string | null;
  pilot: string | null;
  flown: string | null;
};
