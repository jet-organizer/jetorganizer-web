type Credential = { record: string; revision: string; type: string; number: string; authority: string };
export type DeferralOptions = {
  versions: string[]; pilot: string; date: string;
  watches: { id: string; actor: string; detail: string }[];
  licenses: Credential[];
  advisors: { member: string; name: string; credential: Credential }[];
};

export const categories = ["A", "B", "C", "D"] as const;

// Local test policy. Use calendar dates throughout, independent of the browser time zone.
export function deferralDeadline(date: string, category: string, manual: string) {
  const days = category === "A" && /^[1-9]\d{0,6}$/.test(manual) ? Number(manual)
    : category === "B" ? 3 : category === "C" ? 10 : category === "D" ? 120 : null;
  const start = new Date(date + "T00:00:00Z");
  if (!days || !Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) return null;
  start.setUTCDate(start.getUTCDate() + days);
  if (start.getUTCFullYear() > 9999) return null;
  return { days, due: start.toISOString().slice(0, 10) };
}

export function readDeferral(form: FormData, date: string, today: string) {
  function value(key: string) {
    const item = form.get(key);
    return typeof item === "string" ? item.trim() : "";
  }
  const category = value("category");
  const deadline = deferralDeadline(date, category, value("days"));
  if (!deadline || deadline.due !== value("due")) return { error: "Check the category and MEL interval." };
  if (deadline.due < today) return { error: "The DMI deadline has already passed." };
  const mel = value("mel"), transfer = value("transfer"), detail = value("detail");
  if (!mel || !transfer || mel.length > 120 || transfer.length > 120) {
    return { error: "Enter a MEL reference and transfer number of up to 120 characters each." };
  }
  if (!detail || detail.length > 12000) return { error: "Enter a reason of up to 12,000 characters." };
  const guidance = value("guidance");
  const advisor = guidance === "internal"
    ? { advisorLicense: value("advisorLicense"), advisorRevision: value("advisorRevision") }
    : { firstName: value("firstName"), lastName: value("lastName"), externalLicense: value("externalLicense") };
  if (!["internal", "external"].includes(guidance) || Object.values(advisor).some(v => !v || v.length > 120)) {
    return { error: "Identify the advisor and their license." };
  }
  const license = value("license"), licenseRevision = value("licenseRevision");
  if (!license || !licenseRevision) return { error: "Select a current pilot license." };
  if (value("singleSignature") !== "yes") return { error: "Confirm that a single signature is sufficient." };
  return { values: { category, ...deadline, mel, transfer, detail, guidance, ...advisor, license, licenseRevision, singleSignature: true } };
}
