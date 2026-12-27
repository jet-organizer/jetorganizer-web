export const activityFields = {
  takeoff_day: "Day takeoffs",
  takeoff_night: "Night takeoffs",
  landing_day: "Day landings",
  landing_night: "Night landings",
};
export type CountKey = keyof typeof activityFields;
export const countKeys = Object.keys(activityFields) as CountKey[];
export type Activity = Record<CountKey, number> & {
  aircraft_type: string;
  flown: string;
  source: "internal" | "external";
};
export type ActivityRecord = Omit<Activity, "source"> & { id: string; revision: string } & (
  | { source: Activity["source"] }
  | { source: "logbook"; registration: string }
);
export type ActivityOperation = "list" | "create" | "edit" | "delete";

export function readActivity(form: FormData, today: string): { error: string } | { data: Activity } {
  const result = readCompletedCounts(form, today);
  if ("error" in result) return result;
  const aircraft_type = String(form.get("type") ?? "").trim().toUpperCase();
  const source = form.get("source");
  if (!aircraft_type || (source !== "internal" && source !== "external"))
    return { error: "Choose an aircraft type and activity source." };
  return { data: { aircraft_type, source, ...result.data } };
}

export function readCompletedCounts(form: FormData, today: string):
  { error: string } | { data: Record<CountKey, number> & { flown: string } } {
  const flown = String(form.get("flown") ?? "");
  const date = new Date(flown + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(flown) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== flown || flown > today)
    return { error: "Choose a valid activity date on or before today (UTC)." };
  const counts = {} as Record<CountKey, number>;
  for (const key of countKeys) {
    const value = String(form.get(key) ?? "").trim();
    if (!/^\d+$/.test(value) || Number(value) > 2147483647)
      return { error: "Enter a nonnegative whole number for each count." };
    counts[key] = Number(value);
  }
  if (!countKeys.some(key => counts[key])) return { error: "Record at least one takeoff or landing." };
  return { data: { flown, ...counts } };
}
