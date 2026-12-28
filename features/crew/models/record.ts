export const kinds = {
  license: "License / document",
  medical: "Medical certificate",
  passport: "Passport",
  training: "Training",
} as const;
export type Kind = keyof typeof kinds;
export const licenseTypes = [
  "Private", "ATP", "Commercial", "CFI", "CFII", "MEI", "TRI", "TRE",
  "Radio Telephone Operator", "Driver License", "Flight Attendant", "A&P",
  "Avionics", "Check Airman", "Dispatcher License",
];
export const medicalClasses = ["1st", "2nd", "3rd"];
export const maxFileBytes = 150 * 1024;
export const acceptedTypes = ["image/jpeg", "image/png", "application/pdf"];

export type Member = {
  id: string;
  name: string;
  organization: string;
  kinds: Kind[];
  canManage: boolean;
};

export type Attachment = { source?: "fuel"; id: string; name: string; size: number };
export type CrewRecord = {
  id: string;
  member: string;
  revision: string;
  kind: Kind;
  issued: string;
  expires: string | null;
  notice: string | null;
  details: Record<string, string>;
  files: Attachment[];
};

export function titleOf(record: CrewRecord) {
  const { kind, details } = record;
  switch (kind) {
    case "license": return details.licenseType;
    case "medical": return details.medicalClass + " class medical";
    case "passport": return details.nationality + " · Passport";
    case "training": return details.title;
  }
}

export function expirationState(record: Pick<CrewRecord, "expires" | "notice">, today: string) {
  if (!record.expires) return "No expiration";
  if (record.expires < today) return "Expired";
  if (record.notice && record.notice <= today) return "Due soon";
  return "Current";
}

export function localDate() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

const fields = {
  license: ["licenseType", "number", "authority"],
  medical: ["medicalClass", "authority"],
  passport: ["number", "nationality", "birth"],
  training: ["title", "company", "aircraft", "grounding"],
};

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function readRecord(form: FormData) {
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const kind = field("kind") as Kind;
  if (!Object.hasOwn(kinds, kind)) return { error: "Choose a document type." };
  const issued = field("issued");
  const expires = kind === "license" && form.has("permanent") ? null : field("expires");
  const details: Record<string, string> = Object.fromEntries(fields[kind].map(name => [name, field(name)]));
  if (!isDate(issued) || (expires !== null && !isDate(expires))) return { error: "Enter valid dates." };
  if (expires && expires < issued) return { error: "Expiration cannot precede the issue or signoff date." };
  if (kind === "passport" && (!isDate(details.birth) || details.birth > issued)) return { error: "Check the birth date and issue date." };
  if (kind === "license" && !licenseTypes.includes(details.licenseType)) return { error: "Choose a license type." };
  if (kind === "medical" && !medicalClasses.includes(details.medicalClass)) return { error: "Choose a medical class." };
  if (kind === "training" && !["Yes", "No"].includes(details.grounding)) return { error: "Choose a grounding option." };
  if (Object.values(details).some(value => !value || value.length > 160)) return { error: "Complete each field using up to 160 characters." };
  return { data: { kind, issued, expires, details } };
}

export function validateUploads(files: File[]) {
  if (files.some(file => !file.size || file.size > maxFileBytes || !acceptedTypes.includes(file.type))) {
    return "Select JPG, PNG or PDF files up to 150 KB each.";
  }
  if (files.some(file => !file.name.trim() || file.name.length > 240)) {
    return "Use file names between 1 and 240 characters.";
  }
  if (files.reduce((total, file) => total + file.size, 0) > 900 * 1024) {
    return "Save up to 900 KB at a time. Edit the record to attach more files.";
  }
  return null;
}

export function fileType(bytes: Uint8Array) {
  const starts = (...signature: number[]) => signature.every((v, i) => bytes[i] === v);
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)) return "image/png";
  if (starts(37, 80, 68, 70, 45)) return "application/pdf";
  return null;
}

export async function matchesAttachment(blob: Blob, expectedSize: number) {
  if (!blob.size || blob.size !== expectedSize || blob.size > maxFileBytes) return false;
  const header = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  return fileType(header) === blob.type;
}

export type DocumentItem = {
  id: string;
  record: CrewRecord;
  member: Member;
  name: string;
  type: string;
  crew: string;
  expires: string | null;
  status: ReturnType<typeof expirationState>;
  files: number;
};

export function browseDocuments(records: CrewRecord[], members: Member[], today: string, filters: {
  search: string;
  type: string;
  status: string;
  sort: { column: string | number; direction: "ascending" | "descending" };
}) {
  const people = new Map(members.map(member => [member.id, member]));
  const query = filters.search.trim().toLocaleLowerCase("en-US");
  const items: DocumentItem[] = [];
  for (const record of records) {
    const member = people.get(record.member);
    if (!member) continue;
    const type = kinds[record.kind];
    const status = expirationState(record, today);
    if (filters.type !== "All types" && filters.type !== type) continue;
    if (filters.status !== "All statuses" && filters.status !== status) continue;
    const name = titleOf(record);
    if (query && ![member.name, member.organization, type, name, ...Object.values(record.details),
      ...record.files.map(file => file.name)].some(text => text.toLocaleLowerCase("en-US").includes(query))) continue;
    items.push({
      id: record.id, record, member, name, type, status, crew: member.name,
      expires: record.expires, files: record.files.length,
    });
  }
  const { column, direction } = filters.sort;
  const key = column === "name" || column === "type" || column === "crew" || column === "status" || column === "files"
    ? column : "expires";
  const collator = new Intl.Collator("en-US", { numeric: true, sensitivity: "base" });
  return items.sort((a, b) => {
    const first = a[key];
    const second = b[key];
    if (first === null || second === null) return Number(first === null) - Number(second === null);
    const order = collator.compare(String(first), String(second));
    return direction === "ascending" ? order : -order;
  });
}
