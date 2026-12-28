export const signoffLabels = {
  corrective: "Corrective action", watch: "Watch item (MWI)", resolve_watch: "Resolve watch item",
};
export type Operation = keyof typeof signoffLabels;
export type LicenseChoice = {
  operation: Operation; type: string; id: string | null; revision: string | null;
  number: string | null; authority: string | null; issued: string | null; expires: string | null;
};
export type SignoffOptions = {
  technician: string;
  versions: string[];
  earliest: string;
  watches: { id: string; date: string | null; actor: string; detail: string }[];
  choices: LicenseChoice[];
};

export function signoffChoices(options: SignoffOptions, operation: string, date: string) {
  return options.choices.filter(choice => choice.operation === operation && choice.id && choice.revision &&
    choice.issued && choice.issued <= date && (!choice.expires || choice.expires >= date));
}

export function readSignoff(form: FormData, today: string) {
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const operation = value("operation");
  const date = value("date");
  const detail = value("detail");
  const day = new Date(date + "T00:00:00Z");
  if (!Object.hasOwn(signoffLabels, operation)) return { error: "Select a signoff action." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== date || date > today) {
    return { error: "Choose a valid execution date on or before today (UTC)." };
  }
  if (!detail || detail.length > 12000) return { error: "Enter work details of up to 12,000 characters." };
  if (!value("license") || !value("licenseRevision")) return { error: "Select a current license for this action." };
  if (value("singleSignature") !== "yes") return { error: "Confirm this work does not require a second signature." };
  return { values: {
    operation, executed_on: date, description: detail, license_id: value("license"),
    license_revision: value("licenseRevision"), single_signature: true,
  } };
}
