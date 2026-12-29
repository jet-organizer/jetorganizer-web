import type { Attachment } from "../crew/models/record";

export const partFields = [
  ["partOff", "Part number OFF"], ["serialOff", "Serial number OFF"],
  ["partOn", "Part number ON"], ["serialOn", "Serial number ON"],
  ["tool", "Calibrated tool"],
] as const;
export type PartRecord = Record<typeof partFields[number][0] | "due", string>;
export type WorkAttachment = Attachment & { partIndex?: number | null };

export function readParts(form: FormData, operation: string) {
  const columns = partFields.map(([key]) => form.getAll(key));
  const dates = form.getAll("partDue");
  const parts: PartRecord[] = [];
  if (columns.some(values => values.length !== dates.length)) return { error: "Complete each parts record." };
  if (dates.length && !["corrective", "resolve_watch", "resolve_dmi"].includes(operation)) {
    return { error: "Parts require corrective work or a resolution." };
  }
  for (const [index, due] of dates.entries()) {
    const date = typeof due === "string" && /^\d{4}-\d\d-\d\d$/.test(due) && !due.startsWith("0000")
      ? new Date(due + "T00:00:00Z") : null;
    if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== due) {
      return { error: `Part ${index + 1} needs a valid calibration due date.` };
    }
    const part = { due } as PartRecord;
    for (const [column, [key, label]] of partFields.entries()) {
      const value = columns[column][index];
      if (typeof value !== "string" || (key !== "tool" && !value.trim()) ||
          value.length > 120 || /\p{Cc}/u.test(value)) {
        return { error: `Part ${index + 1} · Check ${label.toLowerCase()} (up to 120 characters).` };
      }
      part[key] = value.trim();
    }
    parts.push(part);
  }
  return { parts };
}
