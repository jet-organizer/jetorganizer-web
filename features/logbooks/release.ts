export type ReleaseOptions = {
  signer: string;
  work: string;
  version: number;
  detail: string;
  workDate: string;
  versions: string[];
  licenses: { id: string; revision: string; number: string; authority: string; issued: string }[];
};

export function readRelease(form: FormData, context: ReleaseOptions, today: string) {
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const inspection = field("inspectionType");
  const station = field("station");
  const date = field("date");
  if (!inspection || inspection.length > 120) return { error: "Enter the type of inspection." };
  if (!station || station.length > 120) return { error: "Enter the release station." };
  const day = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== date || date < context.workDate || date > today) {
    return { error: "Choose a release date from the work date through today (UTC)." };
  }
  const license = context.licenses.find(l => l.id === field("license") && l.revision === field("licenseRevision"));
  if (!license || date < license.issued) return { error: "Select a valid A&P license for the release date." };
  return { values: { work_id: context.work, expected_versions: context.versions, released_on: date,
    inspection_type: inspection, station, license_id: license.id, license_revision: license.revision } };
}
