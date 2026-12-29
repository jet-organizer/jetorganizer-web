import { readParts } from "../../features/logbooks/parts.ts";
import { creator, day, id, matchAta, present, text } from "./bubble.mjs";

export function readings(row, plane, context, flag) {
  const values = {};
  function check(label, source, current, decimal = false) {
    const valid = n => Number.isFinite(n) && n >= 0 && (decimal || Number.isSafeInteger(n));
    if (!valid(source)) flag("MISSING_OR_INVALID_READING", label);
    else if (!valid(current)) flag("AIRCRAFT_READING_UNKNOWN", label);
    else if (source > current) flag("READING_ABOVE_CURRENT", label, { historical: source, current });
    values[label] = valid(source) ? source : null;
  }
  function minutes(hours, minutes) {
    return Number.isSafeInteger(hours) && hours >= 0 && Number.isInteger(minutes) && minutes >= 0 && minutes < 60
      ? hours * 60 + minutes : null;
  }
  for (const unit of ["airframe_total_time", "engine1", "engine2", "engine3", "apu"]) {
    const aircraftKey = unit === "airframe_total_time" ? "aircraft" : unit;
    const installed = unit === "apu" ? context.hasApu : !unit.startsWith("engine") || Number(unit.at(-1)) <= context.engineCount;
    const h = row[unit + "_hor"], m = row[unit + "_min"], cycles = row[unit + "_cycles"];
    if (!installed) {
      if ([h, m, cycles].some(present)) flag("UNEXPECTED_COMPONENT", unit);
      continue;
    }
    check(unit + "_minutes", minutes(h, m), minutes(plane[aircraftKey + "_hour"], plane[aircraftKey + "_minutes"]));
    if (aircraftKey !== "aircraft") check(unit + "_cycles", cycles, plane[unit + "_total_cycles"]);
  }
  check("landings", row.aircraft_total_landings, plane.aircraft_total_landings);
  // Fuel can go up or down between the report and the aircraft snapshot.
  if (!Number.isFinite(row.current_fuel_on_board) || row.current_fuel_on_board < 0) flag("INVALID_FUEL", "current_fuel_on_board");
  else values.fuel = row.current_fuel_on_board;
  return values;
}

export function classification(row, chapters, sections, flag) {
  if (!present(row.ata_chapter) && !present(row.ata_section)) return null;
  const chapter = chapters.get(row.ata_chapter);
  const section = sections.get(row.ata_section);
  const result = chapter && (!present(row.ata_section) || section) ? matchAta(chapter, section) : null;
  if (!result) flag("UNRESOLVED_ATA", "ata_chapter");
  return result;
}

export function checkPart(part, path, flag, files) {
  if (part["save?"] !== true) flag("UNCONFIRMED_PART", path);
  const form = new FormData();
  for (const [key, field] of Object.entries({
    partOff: "part_number_off", serialOff: "serial_number_off", partOn: "part_number_on",
    serialOn: "serial_number_on", tool: "calibrated_tool",
  })) {
    if (key === "tool" && part[field] == null) form.set(key, "");
    else if (typeof part[field] !== "string") flag("INVALID_PART_FIELD", path + "." + field);
    else form.set(key, part[field]);
  }
  form.set("partDue", day(part.calibrated_tool_due_date) ?? "");
  if (readParts(form, "corrective").error) flag("INVALID_PART_OR_TOOL", path);
  return files.attachments(part.attachments, path + ".attachments");
}

export function history(row, actions, date, context, users, files, path, flag) {
  const status = Array.isArray(row.status) ? row.status : [row.status];
  const has = value => status.includes(value);
  const closed = has("Closed") || has("Closed/DMI");
  const voided = has("Voided");
  const dmi = has("DMI") || has("Closed/DMI") || has("Expired");
  const supported = ["Open", "Closed", "Closed/DMI", "DMI", "MWI", "Expired", "Voided", "Deferral", "Signoff"];
  const validStatus = Number(closed) + Number(has("Open")) + Number(voided) === 1 &&
    status.every(s => supported.includes(s)) && new Set(status).size === status.length;
  if (!validStatus) flag("INVALID_STATUS", path);
  for (const field of ["MWI", "DMI", "deferral?", "signoff?", "inspector_required?", "airworthiness_release"]) {
    if (present(row[field]) && typeof row[field] !== "boolean") flag("INVALID_FLAG", path + "." + field);
  }
  const types = new Set();
  const matched = new Set();
  const sequence = [];
  for (const { type, action, at, field } of actions) {
    if (types.has(type)) flag("REPEATED_ACTION_TYPE", at);
    types.add(type);
    if (!present(row[field])) flag("MISSING_ACTION_BACKLINK", at);
    else if (row[field] !== id(action)) flag("ACTION_LINK_CONFLICT", at);
    else matched.add(type);
    const executed = day(action.date);
    if (!executed || executed < date || executed > context.asOf) flag("INVALID_ACTION_DATE", at + ".date");
    if (!text(action.detail) || action.detail.trim().length > 12000) flag("INVALID_ACTION_DETAIL", at);
    if (!users.has(creator(action))) flag("UNMAPPED_ACTION_USER", at);
    if (!text(action.license_user) && !text(action.license_guest)) flag("MISSING_LICENSE", at);
    if (text(action.license_guest)) flag("REVIEW_GUEST_SIGNER", at);
    files.signature(action.signature, at + ".signature", true);
    const bytes = type === "deferrals" && action.attachments === undefined ? 0 :
      files.attachments(action.attachments, at + ".attachments");
    if (bytes > 900 * 1024) flag("ATTACHMENTS_TOO_LARGE", at);
    sequence.push({ type, path: at, date: executed, bytes, sourceDate: action.date });
  }
  for (const [type, field] of Object.entries(actionTypes)) {
    if (present(row[field]) && !matched.has(type)) {
      flag("MISSING_ACTION", path + "." + field);
    }
  }
  // Preserve workflow order for day-only ties. Compare instants when both timestamps exist.
  sequence.sort((a, b) => {
    if (!a.date || !b.date) return Number(!!b.date) - Number(!!a.date);
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.sourceDate.length === 10 || b.sourceDate.length === 10) return 0;
    return Date.parse(a.sourceDate) - Date.parse(b.sourceDate);
  });
  const watch = types.has("watch"), corrective = types.has("corrective"), deferred = types.has("deferrals");
  if (corrective && sequence.at(-1).type !== "corrective") flag("ACTION_ORDER_CONFLICT", path);
  if (deferred && corrective) flag("REVIEW_DMI_RESOLUTION", path);
  const due = day(row.dmi_expire_date);
  if (deferred && (!["A", "B", "C", "D"].includes(row["DMI Category"]) ||
      !due || due < date)) flag("INVALID_DMI_TERMS", path);
  if ((row.MWI === true || has("MWI")) && !watch) flag("MISSING_WATCH_HISTORY", path);
  if ((row.DMI === true || row["deferral?"] || has("Deferral") || dmi) && !deferred) flag("MISSING_DEFERRAL_HISTORY", path);
  if ((row["signoff?"] || has("Signoff")) && !watch && !corrective) flag("MISSING_SIGNOFF_HISTORY", path);
  if (watch && deferred) flag("REVIEW_WATCH_DEFERRAL", path);
  const activeWatch = !voided && watch && !corrective;
  if (!voided && (closed !== !!(corrective || deferred) || activeWatch !== has("MWI") ||
      dmi !== (deferred && !corrective))) flag("STATUS_HISTORY_CONFLICT", path);
  if (voided && (dmi || has("MWI"))) flag("VOID_WITH_ACTIVE_FLAGS", path);
  if (row.airworthiness_release) flag("REVIEW_RELEASE_EVIDENCE", path);
  files.signature(row.signature, path + ".signature", false);
  files.signature(row.signature_inspector, path + ".signature_inspector", row["inspector_required?"] === true);
  return { status: !validStatus ? null : voided ? "Voided" : closed ? "Closed" : "Open",
    activeWatch, activeDmi: !voided && dmi, dmiDue: due,
    sequence: sequence.map(({ type, path, date, bytes }) => ({ type, path, date, bytes })) };
}

export const actionTypes = { watch: "mwi_action", deferrals: "dmi_action", corrective: "corrective_action" };
