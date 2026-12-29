import { constants, closeSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";
import { basename, join } from "node:path";
import { fileType, validateUploads } from "../../features/crew/models/record.ts";

const tables = ["aircraft", "maintenance", "watch", "corrective", "deferrals", "parts", "chapters", "sections"];
export const text = value => typeof value === "string" && !!value.trim();
export const record = value => !!value && typeof value === "object" && !Array.isArray(value);
export const id = row => row["unique id"] ?? row._id;
export const creator = row => row["Created By"] ?? row.Creator;
export const present = value => value !== null && value !== undefined && value !== "";

export function day(value) {
  if (!text(value) || !/^(?!0000)\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))?$/.test(value)) return null;
  const date = value.slice(0, 10);
  if (!Number.isFinite(Date.parse(value)) || new Date(date).toISOString().slice(0, 10) !== date) return null;
  return new Date(value).toISOString().slice(0, 10);
}

// Only read regular files immediately inside the operator-selected directory.
function localFile(directory, name, read) {
  if (!text(name) || basename(name) !== name || /[\\:\0]/.test(name)) throw new Error("Unsafe filename");
  const fd = openSync(join(directory, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error("Expected a regular file");
    return read(fd, stat.size);
  } finally {
    closeSync(fd);
  }
}

export function loadExport(directory) {
  const load = name => {
    try {
      return localFile(directory, name + ".json", fd => JSON.parse(readFileSync(fd, "utf8").replace(/^\uFEFF/, "")));
    } catch {
      throw new Error(`Cannot read ${name}.json as local JSON.`);
    }
  };
  const context = load("context");
  const data = { context };
  for (const name of tables) {
    const rows = load(name);
    if (!Array.isArray(rows) || !rows.every(record)) throw new Error(`Expected an array of objects in ${name}.json.`);
    data[name] = rows;
  }
  if (data.aircraft.length !== 1 || !record(context) || !record(context.target) ||
      !Array.isArray(context.users) || !context.users.every(record) || !Array.isArray(context.target.folios) ||
      !record(context.stations) || !record(context.files) || day(context.asOf) !== context.asOf || !text(context.asOf) ||
      ![1, 2, 3].includes(context.engineCount) || typeof context.hasApu !== "boolean") {
    throw new Error("Check context.json and supply exactly one source aircraft.");
  }
  return data;
}

// The checked-in seed is the source of truth, including duplicate chapter and section codes.
const sql = readFileSync(new URL("../../supabase/migrations/20261228151446_maintenance_report.sql", import.meta.url), "utf8");
function catalog(table) {
  const tuples = sql.split("insert into private.ata_" + table + "(")[1].split("values\n")[1].split(";\n")[0];
  return tuples.split(",\n").map(line => {
    const values = [...line.matchAll(/'((?:[^']|'')*)'/g)].map(m => m[1].replaceAll("''", "'"));
    if (values.length !== (table === "chapters" ? 3 : 4)) throw new Error("Check the ATA seed format.");
    return values;
  });
}
const chapters = catalog("chapters");
const sections = catalog("sections");

export function matchAta(chapter, section) {
  const matches = (number, description) => ([, code, title]) =>
    Number.isInteger(number) && Number(code) === number && text(description) &&
    title.trim().toLowerCase() === description.trim().toLowerCase();
  const candidates = chapters.filter(matches(chapter.chapter_number, chapter.description));
  if (candidates.length !== 1) return null;
  const [key] = candidates[0];
  if (!section) return { chapter: key };
  if (section.ata_chapter_number !== chapter.chapter_number) return null;
  const options = sections.filter(([parent]) => parent === key).map(row => row.slice(1))
    .filter(matches(section.section_number, section.description));
  return options.length === 1 ? { chapter: key, section: options[0][0] } : null;
}

export function evidenceReader(directory, files, flag) {
  const counts = { attachments: 0, signatures: 0, checkedFiles: 0 };
  function inspect(ref, path, signature) {
    if (!text(ref) || !Object.hasOwn(files, ref)) return flag("FILE_NOT_MAPPED", path);
    const name = files[ref];
    try {
      const file = localFile(directory, name, (fd, size) => {
        const header = Buffer.alloc(8);
        const type = fileType(header.subarray(0, readSync(fd, header)));
        return { name, size, type };
      });
      if (validateUploads([file]) || (signature && file.type === "application/pdf")) return flag("FILE_INVALID", path);
      counts.checkedFiles++;
      return file.size;
    } catch {
      flag("FILE_UNREADABLE", path);
    }
  }
  function attachments(refs, path) {
    if (!Array.isArray(refs)) {
      flag("INVALID_FILE_LIST", path);
      return 0;
    }
    if (new Set(refs).size !== refs.length) flag("DUPLICATE_ATTACHMENT", path);
    counts.attachments += refs.length;
    return refs.reduce((sum, ref, index) => sum + (inspect(ref, path + "[" + index + "]", false) ?? 0), 0);
  }
  function signature(ref, path, required) {
    if (!present(ref)) {
      if (required) flag("MISSING_SIGNATURE", path);
      return;
    }
    counts.signatures++;
    inspect(ref, path, true);
    // A legacy image cannot establish a Web signature or the identity of its author.
    flag("LEGACY_SIGNATURE_REVIEW", path);
  }
  return { counts, attachments, signature };
}
