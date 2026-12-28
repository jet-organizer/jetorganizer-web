type Report = {
  id: string;
  date: string;
  folio: string;
  station: string;
  reporter: string;
  detail: string;
  status: "Open" | "Closed" | "Voided";
  mwi: boolean;
  dmi: boolean;
  due: string | null;
  snapshot: { registration: string; type: string; owner: string | null; serial: string | null };
  ata: { chapter?: string; section?: string };
};

// Only project fields used by the list and detail. The RPC also returns operational
// readings and role flags, which should stay on the server for this view.
export function discrepancyRow(report: Report) {
  const { id, date, folio, station, reporter, status, detail, snapshot } = report;
  const { registration, type, owner, serial } = snapshot;
  const ata = [report.ata.chapter, report.ata.section].filter(Boolean).join("-");
  const mwi = status !== "Voided" && report.mwi;
  const dmi = status !== "Voided" && report.dmi;
  return {
    id, date, folio, station, reporter, status, detail, registration, type, owner, serial, ata,
    mwi, dmi, due: dmi ? report.due ?? "" : "",
    searchText: [station, ata && "ATA " + ata, type, mwi && "MWI", dmi && "DMI"].filter(Boolean).join(" "),
  };
}

export type Discrepancy = ReturnType<typeof discrepancyRow>;

export function matchesStatus(row: Discrepancy, status: string) {
  if (status === "MWI") return row.mwi;
  if (status === "DMI") return row.dmi;
  if (status === "Closed/DMI") return row.status === "Closed" && row.dmi;
  return row.status === status;
}

export function discrepancyTotals(rows: Discrepancy[]) {
  const totals = { Open: 0, Closed: 0, MWI: 0, DMI: 0 };
  for (const row of rows) {
    if (row.status !== "Voided") totals[row.status]++;
    if (row.mwi) totals.MWI++;
    if (row.dmi) totals.DMI++;
  }
  return totals;
}
