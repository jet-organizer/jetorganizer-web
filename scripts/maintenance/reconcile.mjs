import { discrepancyTotals } from "../../features/logbooks/maintenance.ts";
import { checkInventory, creator, day, evidenceReader, id, loadExport, present, text } from "./bubble.mjs";
import { actionTypes, checkPart, classification, history, readings } from "./history.mjs";
import { numbering } from "./numbering.mjs";

function uuid(value) {
  return text(value) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

export function reconcile(directory) {
  const data = loadExport(directory);
  const { context, aircraft: [plane], maintenance } = data;
  const { target, sourceAccount, targetAccount } = context;
  const findings = [];
  function flag(code, path, details) {
    findings.push({ code, path, ...details });
  }
  const files = evidenceReader(directory, context.files, flag);
  function index(rows, name, key = id) {
    const byId = new Map();
    rows.forEach((row, i) => {
      const value = key(row);
      if (!text(value)) flag("MISSING_ID", `${name}[${i}]`);
      else if (byId.has(value)) flag("DUPLICATE_ID", `${name}[${i}]`);
      else byId.set(value, row);
    });
    return byId;
  }

  const sourceOnly = target === null;
  checkInventory(data, flag);
  if (!text(sourceAccount) || plane.account !== sourceAccount || !text(id(plane)) ||
      !text(plane.aircraft_registration) || plane.aircraft_registration !== (sourceOnly ? context.registration : target.registration) ||
      (!sourceOnly && (!uuid(targetAccount) || !uuid(target.id) || target.account_id !== targetAccount ||
        id(plane) !== target.sourceId))) {
    throw new Error("Aircraft identity, registration or account mapping does not match.");
  }
  // Fail before emitting a folio or reading any evidence from an unrelated aircraft.
  if (maintenance.some(row => row.aircraft !== id(plane) || row.account !== sourceAccount)) {
    throw new Error("Maintenance export includes missing or out-of-scope references.");
  }
  const users = index(context.users, "context.users", user => user.sourceId);
  if (sourceOnly) flag("TARGET_NOT_VERIFIED", "context.target");
  else index(context.users, "context.users", user => user.id);
  context.users.forEach((user, i) => {
    if (user.account !== sourceAccount || (!sourceOnly && (user.account_id !== targetAccount || !uuid(user.id)))) {
      users.delete(user.sourceId);
      flag("INVALID_USER_MAPPING", `context.users[${i}]`);
    }
  });
  const chapters = index(data.chapters, "chapters");
  const sections = index(data.sections, "sections");
  const reports = index(maintenance, "maintenance");
  const linked = new Map([...reports.keys()].map(key => [key, { actions: [], parts: [] }]));
  for (const [type, field] of Object.entries(actionTypes)) {
    index(data[type], type);
    data[type].forEach((action, i) => {
      const at = `${type}[${i}]`;
      const parent = linked.get(action.logbook);
      if (!parent) flag("ORPHAN_ACTION", at);
      else parent.actions.push({ action, field, type, at });
    });
  }
  index(data.parts, "parts");
  data.parts.forEach((part, i) => {
    const parent = linked.get(part.logbook_maintenance);
    const path = `parts[${i}]`;
    if (!parent) flag("ORPHAN_PART", path);
    else parent.parts.push({ part, path });
  });

  const numbers = numbering(plane, target, maintenance, flag);
  if (findings.some(f => f.code === "INCOMPLETE_EXPORT")) numbers.candidate = null;
  const entries = maintenance.map((row, i) => {
    const path = `maintenance[${i}]`;
    const problem = (code, field, details) => flag(code, path + "." + field, details);
    const date = day(row.date);
    if (!date || date > context.asOf) problem("INVALID_REPORT_DATE", "date");
    if (!text(row.discrepancy) || row.discrepancy.trim().length > 12000) problem("INVALID_DISCREPANCY", "discrepancy");
    const station = text(row.station) && Object.hasOwn(context.stations, row.station) ? context.stations[row.station] : null;
    if (!text(station) || station.trim().length > 120) problem("INVALID_STATION", "station");
    if (!users.has(creator(row))) problem("UNMAPPED_REPORTER", "Creator");
    if (present(row.technician) && !users.has(row.technician)) problem("UNMAPPED_TECHNICIAN", "technician");
    const { actions, parts } = linked.get(id(row)) ?? { actions: [], parts: [] };
    const state = history(row, actions, date, context, users, files, path, flag);
    const work = state.sequence.find(action => action.type === "corrective");
    if (parts.length && !work) flag("PART_WITHOUT_CORRECTIVE_ACTION", path);
    const partBytes = parts.reduce((sum, item) => sum + checkPart(item.part, item.path, flag, files), 0);
    if (partBytes + (work?.bytes ?? 0) > 900 * 1024) flag("WORK_FILES_TOO_LARGE", path);
    const reportBytes = files.attachments(row.attachment_discrepancy, path + ".attachment_discrepancy")
      + files.attachments(row.documents, path + ".documents");
    if (reportBytes > 900 * 1024) flag("REPORT_FILES_TOO_LARGE", path);
    if (present(row.pdf_logbook)) files.attachments([row.pdf_logbook], path + ".pdf_logbook");
    return {
      index: i, folio: text(row.logbook_formatted) && /^[\w-]+-\d+$/.test(row.logbook_formatted) ? row.logbook_formatted : null,
      date, ...state, parts: parts.length, ata: classification(row, chapters, sections, problem),
      readings: readings(row, plane, context, problem),
    };
  });
  return {
    mode: sourceOnly ? "source-only" : "dry-run", result: findings.length ? "review" : "checked",
    totals: discrepancyTotals(entries.filter(e => e.status).map(e => ({
      status: e.status, mwi: e.activeWatch, dmi: e.activeDmi,
    }))),
    numbers, evidence: files.counts, entries, findings,
  };
}
