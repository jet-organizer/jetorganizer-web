# Maintenance logbook data model

[Business rules and Bubble evidence · JET-12](https://linear.app/jetorg/issue/JET-12) · [Access decisions · JET-6](https://linear.app/jetorg/issue/JET-6)

Migration `20261228140927_maintenance_logbook_model.sql` adds the database model and three authenticated RPCs. It has no data import, email sender or UI. Apply it after `20261228042237_logbook_print.sql` before connecting a client. A Git merge alone does not apply the hosted migration.

## Relationships

| Private relation | Purpose |
| --- | --- |
| `ata_chapters` and `ata_sections` | Bubble catalog with distinct keys for variants that share a display code. Section keys are scoped to a chapter. |
| `technician_aircraft` | Registration assignments linked to the Technician role. Removing the role or aircraft removes its assignments. Pilot eligibility stays separate. |
| `maintenance_entries` | One immutable report header per aircraft and folio. The header captures its tenant, aircraft, reporter, date, station, request key and aircraft readings. |
| `maintenance_actions` | Ordered events on an entry. Kinds are report, watch, defer, corrective, resolve_dmi, release and void. Actor identity and acting role belong to the event. |
| `maintenance_versions` | Original contents and proposed changes for each action, including signature evidence, reason, review and DMI deadline. |
| `maintenance_attachments` | Private JPG, PNG or PDF evidence up to 150 KiB per file, linked to the exact version. |
| `maintenance_deliveries` | Delivery outcomes for repair and tracking messages, keyed by request and linked to a version. |
| `maintenance_current` | View selecting the latest effective version of each action. Pending and rejected proposals stay out of the projection. |

Tables have RLS enabled and no client grants. Public invoker functions call narrowly granted private functions with a fixed search path. Account membership, roles and assignments come from live database rows. A management role grants fleet access. Pilot and Technician capabilities each require their own registration assignment. Pilot eligibility also requires the current aircraft type rating. Mixed roles can see the union of assigned aircraft. Aircraft Owner, JetOrg and Dispatcher without Pilot do not receive maintenance access through these functions.

## RPC contract

- `technician_assignments(member)` returns the target profile revision and aircraft IDs. Account directory managers replace the set using `technician_assignments(member, expected_revision, planes)`. An empty array clears it. A stale revision fails. Inviting or editing a pilot does not grant technical access.
- `report_maintenance(plane_id, request_key, reported_on, station_code, discrepancy, ata_chapter, ata_section)` returns the entry UUID. Generate one request UUID per logical submission and reuse it on network retries. ATA fields are optional catalog keys. A section requires a matching chapter. Report dates use the UTC calendar and cannot be in the future.
- `maintenance_logbooks(plane_id)` lists scoped summaries for one aircraft. Omit the argument to list the visible fleet. Unavailable records return an empty array. Summaries contain the effective discrepancy, ATA fields, snapshot, status, watch and deferral flags, due date and role capabilities. They omit file bytes and pending proposals.

## Add new entry

Apply `20261228151446_maintenance_report.sql` after the maintenance model and directory migrations. It also fixes the original attachment constraint to compare the complete eight-byte PNG signature.

- `maintenance_report_options()` returns the signed-in reporter, eligible aircraft with current readings and the ATA catalog. With no eligible aircraft it returns null and the page hides Add new entry. Active, logbook-enabled aircraft are eligible even with no existing entries or scheduled maintenance. The station defaults to the latest Filled or Amended flight destination, falling back to home base. Confirm or correct it before submitting.
- `submit_maintenance_report` accepts the same fields as `report_maintenance` plus an array of uploads with name, MIME type and base64 data. It returns the ID and folio. The database derives the reporter and captures readings under the aircraft lock. Attachments, report and number commit together. Reusing a request ID with changed fields or different files fails. The form follows the shared upload limits of 150 KiB per file and 900 KiB per submission.
- `maintenance_attachment(file_id)` checks current access to the aircraft and the effective report version on every request. The list contains only attachment IDs, names and sizes. The private download route sends no-store responses and returns 404 for unavailable files.

The December 28, 2026 Bubble test menus contain 85 chapter choices and 410 section rows across those choices. Retain leading zeros and three-digit codes including 33-101. The two 72 choices use keys `72-R` and `72-T`. Bubble showed the same combined section list for both. Preserve distinct labels for repeated numbers and collapse only identical choices in the picker. Store both labels and codes with the report. Changing the chapter clears the selected section.

In Ardia, an Account Superadmin created MNT-00081 with ATA 33-101 and a PNG on an isolated local PostgreSQL 18 database, reloaded the list, reopened the entry and previewed the saved image. A rejected upload left the first number available. An anonymous file request returned 404. Bubble form inspection was read-only. No Bubble folio was issued. Editing and voiding are separate audited workflows. Run `supabase/tests/maintenance_report.sql` for catalog, upload, retry, scope and revocation checks.

## Discrepancy list

Open Flight Ops → Logbooks → Maintenance at `/app/logbooks/maintenance`. The route requires the same active Account session as the Maintenance link. The authenticated `maintenance_logbooks` RPC separately checks the role-specific scope for every row. A user with no visible reports sees an empty state. A missing database function displays an update notice.

Open, Closed, MWI and DMI totals reflect the full authorized result before search, filters and pagination. A discrepancy can count toward multiple indicators. Voided reports remain searchable without contributing to the totals. Closed/DMI entries retain the outstanding DMI badge and date. No expiration cutoff is inferred.

The aircraft filter uses the registration at report time. Search includes the full discrepancy, folio, reporter, registration, aircraft type, station, ATA, status and dates. View shows the report with historical aircraft details. The detail includes historical readings and authorized attachments. The server omits role flags and file content from the list. The current RPC returns all authorized summaries, so filtering and pagination run in the browser.

Ardia verification used an isolated PostgreSQL 18 cluster with seven synthetic reports on two aircraft. Account Superadmin saw seven. Pilot saw six and only the assigned registration. Aircraft Owner had no link and the direct route returned 404. The review covered pagination, DMI after closure, stable totals, combined filters, reset and ATA search. Bubble's test list was inspected read-only. Export, signed actions and operator-specific expiration rules are separate work.

## Technician aircraft in Users

Apply `20261228142609_directory_technician_aircraft.sql` after the maintenance model. The picker appears when `user_directory` returns `canAssignTechnicianAircraft` for an Account directory manager editing or inviting an Account technician. Admins cannot edit Superadmins or read their technical assignments. JetOrg, Aircraft Owner and read-only sessions receive no technical assignments.

The picker uses the account fleet independently of pilot ratings. Search by registration, type or owner. Bulk actions affect only the current matches. A technician may have zero assigned aircraft. Removing the role revokes its assignments and preserves maintenance history.

The directory sends `technicianAircraft` separately from pilot `aircraft`. Omitting the field preserves existing assignments while an explicit empty array revokes them. Edits check the profile revision and commit both sets with the profile and roles. Invitations validate the selection at reservation and again when Auth inserts the user. The trigger uses the stored invitation actor and details.

In Ardia, the existing Bubble test technician's edit page showed the role without a dedicated aircraft picker. The Web picker makes this scope explicit. On localhost, an Account Superadmin assigned and cleared a temporary technician's registration and reopened the profile after each reload. The invitation form was checked without sending email. Run `supabase/tests/directory_technician_aircraft.sql` to verify reservation, Auth insertion, isolation, rollback, stale edits and role removal. Hosted email delivery and Bubble invitation persistence remain unverified.

## Numbering and history

The aircraft row lock serializes report issuance and captures readings before the maintenance counter advances. Identical retries by the same reporter on the same aircraft return the original ID. Conflicting retries fail. A new Web aircraft configured with 81 starts at MNT-00081. Before importing Bubble data, reconcile the last used counter and all prior issued numbers, including voids. Set the next unused serial to at least the highest used number plus one. Neither reporting nor review posts flight hours, landings, engine or APU cycles, fuel or a scheduled maintenance date.

An Open report can have a watch. A corrective action closes the report and ends the watch. A deferral closes the original discrepancy while keeping a separate DMI flag and deadline until resolution. Release is a separate action. Expiration must use the approved operator policy. The schema does not infer a cutoff from the Bubble example.

A proposal references the same action and the next version. Only one proposal per entry can be pending. An independent in-scope manager can decide the unchanged proposal. Rejection requires a reason. A newer action prevents approval against stale context. Signed corrections require new evidence. The database checks stroke structure and signer identity. A trusted signing service must still verify credentials, obtain explicit consent and bind evidence to the exact action content.

## Remaining boundaries and verification

No client can yet append technical actions, submit or decide amendments, issue releases, void entries, attach evidence to signed actions or send messages. Implement those workflows only after confirming the outstanding licensing, DMI, inspection, void and delivery policies in JET-12. Use one transaction per action and its original version. Lock the entry before appending a new action. Recheck all permissions at the server boundary as well as in the database.

Run `supabase/tests/maintenance_logbooks.sql` against an isolated migrated PostgreSQL database. It rolls back its test records. The report and assignment checks use authenticated RPCs. Technical events and review checks use private fixtures to exercise database invariants. The separate concurrency check submitted three parallel reports with two request IDs against the local seed. It produced MNT-00081 and MNT-00082 once each and left FLT-00041 unchanged.
