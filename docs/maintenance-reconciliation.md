# Maintenance history reconciliation

[JET-85](https://linear.app/jetorg/issue/JET-85) covers the first step of [JET-39](https://linear.app/jetorg/issue/JET-39). Run this local check on **one aircraft at a time** before planning an import. It uses no credentials, sends no requests, and never changes files, records, permissions or counters. It has no apply mode.

## Run the example

Use Node 24 from the repository root.

```sh
npm run --silent maintenance:dry-run -- tests/fixtures/maintenance-bubble
```

The [example files](../tests/fixtures/maintenance-bubble) reconstruct the December 29, 2026 observations of TEST-LB-28Q in Bubble version-test. They are hand-authored, with fictional identifiers, users, text, target state and supplemental readings. They are **not a raw export**. The four expected findings produce exit code 1.

- MNT-00082 is Closed with ATA 33-20. The watch precedes the corrective action. Both lack signature evidence in this example. The historical MWI flag does not create an active watch.
- MNT-00083 is Open. Engine 2 shows 80:52 against 80:05 on the aircraft. Engine 3 has zero readings on a two-engine aircraft. Confirm these observations in the raw data before deciding whether the differences come from storage or display.
- The list has one Open, one Closed and zero active MWI or DMI. The tentative next folio is MNT-00084. FLT-00043 remains a separate reference.

## Source review before Web mapping

[JET-86](https://linear.app/jetorg/issue/JET-86) adds a source-only check for an aircraft without verified Web mappings. Use the same command and local table files. Set both `target` and `targetAccount` to JSON `null`, supply the verified `registration`, and include only `sourceId` and `account` for each user. Keep the source account, snapshot date, engine count, APU configuration, stations and files. Omitting a target field or passing a partial target is an input error.

Record an independent inventory in `context.json` before preparing the files. In the Bubble development database, filter reports by the aircraft relationship. Check each action and part table by its link to **each report ID**, including reports with empty action fields. Check the referenced ATA rows. Use saved views restricted to those records when requesting exports. A quick search or a matching last counter alone cannot establish completeness.

The following excerpt uses fictional IDs. Obtain the actual IDs from the source views independently of the downloaded files.

```json
{
  "registration": "TEST-LB-28Q",
  "target": null,
  "targetAccount": null,
  "users": [{ "sourceId": "demo-user", "account": "demo" }],
  "inventory": {
    "aircraft": ["plane"],
    "maintenance": ["entry-82", "entry-83"],
    "watch": ["watch-first", "watch-second"],
    "corrective": ["work-82"],
    "deferrals": [],
    "parts": [],
    "chapters": ["lights"],
    "sections": ["cabin"]
  }
}
```

Source-only runs always return `review` with `TARGET_NOT_VERIFIED`. Web counters and the candidate are null. Keep the inventory when adding verified Web mappings. Unexpected, contradictory or duplicate record IDs stop processing before evidence is opened. Missing expected rows produce `INCOMPLETE_EXPORT` and suppress the candidate, even if the highest serial matches. This check can only establish coverage against the supplied inventory.

### Development evidence on December 29, 2026

The original **App Data** records differ from the reconstructed example above. The local review used the fields visible in the editor. The four filtered JSON exports still need an independent comparison with those observations.

| Check | Observed in development |
| --- | --- |
| Aircraft and reports | Both MNT-00082 and MNT-00083 and the aircraft store engine 2 at 80:52. The aircraft screen displayed 80:05. Preserve the stored minutes. The third engine has zero values in all three records despite two displayed engine groups. Confirm installation independently. |
| Relationships | One Closed report with ATA 33-20 and one Open report. Both resolve to KOPF. No linked DMI actions or parts were found. |
| History | Two distinct MWI rows and one corrective row point to MNT-00082. The report's action fields appear empty. No signatures or attachments were visible on the three actions. The second watch and corrective action share a displayed minute. Verify exact timestamps before determining their order. |
| Numbering | The aircraft has MNT-00083 and FLT-00043. No matching local Web aircraft was found. The earlier candidate belongs to the reconstruction only. |

Each action in `sequence` has a source row path. Review `MISSING_ACTION_BACKLINK`, `REPEATED_ACTION_TYPE`, and `ACTION_LINK_CONFLICT` against the original rows. Retain every row. Never treat a repeated action as permission to discard a record or an empty signature as approval.

An independent local attachment check used a different test aircraft. The authenticated account administrator retrieved a 16,203-byte parts PDF through `maintenance_attachment`. It matched the original file byte for byte. The out-of-scope owner profile received no file. This verifies the local Web access path only. Neither report for TEST-LB-28Q supplied a private attachment for an end-to-end Bubble comparison.

## Prepare a private snapshot

Obtain authorized [Bubble JSON exports](https://manual.bubble.io/help-guides/data/the-database/export-import-data/exporting-data) for the same snapshot. Keep originals private. Prepare copies outside the repository or under the ignored root directory `maintenance-exports/`. Keep locally authorized evidence files alongside the copies. Treat reports as private operational data too.

Use the example as the input contract. Supply a JSON array of objects for each table, even when empty. Use `[]` only for confirmed empty collections. Rename internal keys to the display names below if needed. Preserve IDs as strings, including leading zeros. The checker accepts `_id` or `unique id` and `Creator` or `Created By`. Replace expanded relationship objects with their original IDs. Use JSON numbers, booleans, status labels, ISO dates or ISO timestamps with explicit offsets. Check the meaning of local dates before converting them to UTC. Do not invent defaults for missing evidence.

| File | Source and relationship |
| --- | --- |
| `aircraft.json` | One aircraft with `account`, `aircraft_registration`, both logbook prefixes and current numbers, airframe, engine and APU hours and minutes, landings and cycles. |
| `maintenance.json` | All Maintenance reports for that aircraft and account, including inactive records. Include creator, airport ID in `station`, date, discrepancy, numeric and formatted folios, status, flags, readings, fuel, ATA and action IDs. Preserve `attachment_discrepancy`, `documents`, signatures, inspection requirements, technician, release flag and `pdf_logbook` when applicable. |
| `watch.json`, `corrective.json`, `deferrals.json` | MWI, Corrective and DMI actions. Each `logbook` must link back to the report containing its ID in `mwi_action`, `corrective_action` or `dmi_action`. Include date, creator, detail, license and signature. Include attachment arrays for MWI and Corrective. DMI category and expiration belong on the report. |
| `parts.json` | Parts linked by `logbook_maintenance`. Include `save?`, `part_number_off`, `serial_number_off`, `part_number_on`, `serial_number_on`, optional `calibrated_tool`, `calibrated_tool_due_date` and `attachments`. Keep part and serial numbers as strings. |
| `chapters.json`, `sections.json` | Referenced ATA records with IDs, descriptions, numeric `chapter_number` or `ata_chapter_number` and `section_number`. Number and description must select a unique Web seed entry, including chapter 72 variants and three-digit sections. |
| `context.json` | Operator-supplied reference object described below. |

### Context

- Set `asOf` to the UTC snapshot day (YYYY-MM-DD). Confirm the installed `engineCount` (1–3) and `hasApu` from the aircraft configuration. A zero reading alone cannot establish installation.
- Map `sourceAccount` to the verified Web UUID `targetAccount`. Set `target.sourceId` to the Bubble aircraft ID. Supply its Web `id`, `account_id`, `registration`, `maintenance_logbook_prefix`, `maintenance_logbook_starting_number` and **all** issued `folios`, including voids and earlier prefixes.
- Supply `users` as mappings of Bubble `sourceId` and `account` to Web `id` and `account_id`. Map airport IDs to station codes in `stations`. Never match people by name. Verify these references independently against the authorized account.
- Map each original attachment or signature reference in `files` to a single local filename, for example `{"ref-1":"inspection.pdf"}`. Keep private URLs out of Git. The command never downloads them. Paths and symbolic links are rejected. The checker reads file headers and sizes, applies Web JPG, PNG and PDF limits (150 KiB each, 900 KiB per upload group), and combines corrective and parts attachments. Header checks cannot establish document contents or authenticity. Signature images require manual review.

```sh
npm run --silent maintenance:dry-run -- maintenance-exports/one-aircraft
```

## Read the result

| Exit | Meaning |
| --- | --- |
| 0 | `checked` means the supplied data passed these checks. It does not authorize an import. |
| 1 | `review` includes findings with zero-based source row paths. Resolve them against original evidence and run again. |
| 2 | Input, scope or command error on stderr. No JSON report is produced. Check the aircraft, account, registration and file shapes first. |

The JSON on stdout includes totals, numbering, file reference counts, entries and findings. It omits user identities, free text, file references and signatures. Times in readings are total minutes. Fuel is the historical numeric value without unit conversion. A higher historical counter is a review item, including after component replacement. Day-only action ties follow workflow order and cannot prove the exact time of signing. Invalid status combinations need review before using totals.

Bubble records the last number used. Web stores the next number. For the selected prefix the candidate is the greatest of Web's counter, Bubble's counter plus one and the highest known issued number plus one across both systems. Unknown or contradictory serials, incompatible series and exhausted counters suppress it. Duplicate numbers, collisions, internal source gaps and counter mismatches require review even when a candidate is available. This check cannot detect missing leading records or prove that a snapshot is complete.

Compare the prepared files with the complete authorized export and a private attachment with its original. Verify actor identities, licenses, signature provenance, release evidence and ambiguous action histories separately. A later import must verify persisted records, target counters, retries, concurrent issuance and independent flight numbering. None of those operations runs here.
