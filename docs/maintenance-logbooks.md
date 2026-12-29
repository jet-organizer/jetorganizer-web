# Maintenance logbook data model

[Business rules and Bubble evidence · JET-12](https://linear.app/jetorg/issue/JET-12) · [Access decisions · JET-6](https://linear.app/jetorg/issue/JET-6)

Migration `20261228140927_maintenance_logbook_model.sql` adds the database model and three authenticated RPCs. It has no data import, email sender or UI. Apply it after `20261228042237_logbook_print.sql` before connecting a client. A Git merge alone does not apply the hosted migration.

For a local check before historical import, see [Maintenance history reconciliation](maintenance-reconciliation.md).

## Relationships

| Private relation | Purpose |
| --- | --- |
| `ata_chapters` and `ata_sections` | Bubble catalog with distinct keys for variants that share a display code. Section keys are scoped to a chapter. |
| `technician_aircraft` | Registration assignments linked to the Technician role. Removing the role or aircraft removes its assignments. Pilot eligibility stays separate. |
| `maintenance_entries` | One immutable report header per aircraft and folio. The header captures its tenant, aircraft, reporter, date, station, request key and aircraft readings. |
| `maintenance_actions` | Ordered events on an entry. Kinds are report, watch, defer, corrective, resolve_dmi, release and void. Actor identity and acting role belong to the event. |
| `maintenance_versions` | Original contents, direct report edits and proposed changes for each action, including signature evidence, reason, review and DMI deadline. |
| `maintenance_attachments` | Private JPG, PNG or PDF evidence up to 150 KiB per file, linked to the exact version. |
| `maintenance_retained_files` | Links new versions to retained evidence without copying the bytes. |
| `maintenance_deliveries` | Delivery outcomes for repair and tracking messages, keyed by request and linked to a version. |
| `maintenance_current` | View selecting the latest effective version of each action. Pending and rejected proposals stay out of the projection. |

Tables have RLS enabled and no client grants. Public invoker functions call narrowly granted private functions with a fixed search path. Account membership, roles and assignments come from live database rows. A management role grants fleet access. Pilot and Technician capabilities each require their own registration assignment. Pilot eligibility also requires the current aircraft type rating. Mixed roles can see the union of assigned aircraft. Aircraft Owner, JetOrg and Dispatcher without Pilot do not receive maintenance access through these functions.

## RPC contract

- `technician_assignments(member)` returns the target profile revision and aircraft IDs. Account directory managers replace the set using `technician_assignments(member, expected_revision, planes)`. An empty array clears it. A stale revision fails. Inviting or editing a pilot does not grant technical access.
- `report_maintenance(plane_id, request_key, reported_on, station_code, discrepancy, ata_chapter, ata_section)` returns the entry UUID. Generate one request UUID per logical submission and reuse it on network retries. ATA fields are optional catalog keys. A section requires a matching chapter. Report dates use the UTC calendar and cannot be in the future.
- `maintenance_logbooks(plane_id)` lists scoped summaries for one aircraft. Omit the argument to list the visible fleet. Unavailable records return an empty array. Summaries contain the effective discrepancy, ATA fields, snapshot, status, watch and deferral flags, due date and role capabilities. They omit file bytes and pending proposals.

## Add new entry

Apply `20261228151446_maintenance_report.sql` after the maintenance model and directory migrations. It also fixes the original attachment constraint to compare the complete eight-byte PNG signature.

- `maintenance_report_options()` returns the signed-in reporter, eligible aircraft with current readings and the ATA catalog. The page hides Add new entry when the fleet is empty. The edit migration keeps the catalog available for editable reports, even without eligible aircraft. Active, logbook-enabled aircraft are eligible even with no existing entries or scheduled maintenance. The station defaults to the latest Filled or Amended flight destination, falling back to home base. Confirm or correct it before submitting.
- `submit_maintenance_report` accepts the same fields as `report_maintenance` plus an array of uploads with name, MIME type and base64 data. It returns the ID and folio. The database derives the reporter and captures readings under the aircraft lock. Attachments, report and number commit together. Reusing a request ID with changed fields or different files fails. The form follows the shared upload limits of 150 KiB per file and 900 KiB per submission.
- `maintenance_attachment(file_id)` checks current access to the aircraft and a published report version on every request. The list contains only attachment IDs, names and sizes. The private download route sends no-store responses and returns 404 for unavailable files.

The December 28, 2026 Bubble test menus contain 85 chapter choices and 410 section rows across those choices. Retain leading zeros and three-digit codes including 33-101. The two 72 choices use keys `72-R` and `72-T`. Bubble showed the same combined section list for both. Preserve distinct labels for repeated numbers and collapse only identical choices in the picker. Store both labels and codes with the report. Changing the chapter clears the selected section.

In Ardia, an Account Superadmin created MNT-00081 with ATA 33-101 and a PNG on an isolated local PostgreSQL 18 database, reloaded the list, reopened the entry and previewed the saved image. A rejected upload left the first number available. An anonymous file request returned 404. Bubble form inspection was read-only. No Bubble folio was issued. Editing and voiding are separate audited workflows. Run `supabase/tests/maintenance_report.sql` for catalog, upload, retry, scope and revocation checks.

## Edit entry

Apply `20261228201914_maintenance_edit.sql` after the report migration. The list supplies an edit capability and a revision UUID. Choose **Actions → Edit entry** in a row or **Edit entry** in the detail to correct the station, ATA classification, discrepancy or private attachments. Supply a reason of up to 2,000 characters. Aircraft, folio, date, original reporter and captured readings stay fixed.

- An active Account Admin or Superadmin may edit a report in scope. A reporter needs current aircraft access through an assigned Technician registration or an assigned Pilot registration with a valid type rating. A different crew member with read access cannot edit another reporter's entry.
- Direct edits require an Open report before the first signature. A signed MWI blocks editing even while Open. Pending review, deferral, closure, release and void also block it. Changes to signed records require a separate correction workflow.
- `edit_maintenance_report` locks the entry and rechecks access and the expected revision. A stale save returns `40001`. A reason alone returns `J1201`. A successful edit appends a published version and retains the same folio and counters. Attachments count toward 900 KiB per version including retained files. Removing a file keeps it available on earlier versions.
- **Change history** loads `maintenance_report_history` on demand, newest first. Each version shows the editor, UTC timestamp, reason when applicable, station, ATA, discrepancy and evidence. History and file downloads check current aircraft access. Pending and rejected proposals stay private.

In Ardia on isolated PostgreSQL 18, an Account Superadmin edited a Pilot's MNT-00081. The form required a reason. After reload the list and detail showed the corrected discrepancy and station. Version 1 still previewed the removed PNG and showed the original reporter and station. Two concurrent saves against a separate report produced one version 2 and one stale rejection. Run `supabase/tests/maintenance_edit.sql` and `supabase/tests/maintenance_logbooks.sql` for permissions, transaction rollback, attachments and action locks.

The earlier Bubble version-test walkthrough in JET-12 verified a persisted edit and locked registration and date. That fixture was already Closed on reinspection. No new Bubble edit or deletion was performed. Web keeps the original readings and deliberately blocks editing after signature. The signed correction workflow below is independent of direct edits. Voiding remains separate work.

## Technician signoff

Apply `20261228214022_maintenance_signoff.sql` after the correction migration. An assigned Account Technician can open **Signoff** from the list or the detail of an Open report. Management access and Pilot assignments alone cannot sign.

| Operation | Required entry state | Result |
| --- | --- | --- |
| Corrective action (`corrective`) | Open without a watch | Closed |
| Watch item (`watch`) | Open, including Open + MWI | Append a note, keep Open and count once in MWI |
| Resolve watch item (`resolve_watch`) | Open + MWI | Append a corrective action, clear MWI and close |

The form shows the original discrepancy, folio, aircraft, date, station, ATA and effective watch notes. Enter the execution date, work details and optional JPG, PNG or PDF evidence (150 KiB each, 900 KiB total). Choose an eligible Crew license and either confirm that the work allows a single signature or request an inspection. Changing any work information clears the confirmation and drawing. **Sign and submit** appends the action under the existing folio. A closure does not issue an airworthiness release.

### Parts record and calibrated tools

[JET-45](https://linear.app/jetorg/issue/JET-45) adds `20261229065905_maintenance_parts.sql` after the repair migration. An eligible Technician can add multiple optional parts to a corrective action, watch resolution or local DMI resolution. A watch note, pilot deferral or release alone cannot record a replacement. No inventory, aircraft counter, release or independent signing permission is created.

- Each row requires the removed (OFF) and installed (ON) part and serial numbers. Preserve leading zeros. Calibrated tool is free text defaulting to **No** and may be blank. The required calendar due date starts at today (UTC), including when the tool is No. The form records the date without inferring a calibration policy. Text fields accept up to 120 characters.
- Edit or remove rows inline before signing. Cancel or reload discards unsent rows. Changes invalidate the signature and single-signature confirmation. Work and part files share the private 150 KB per file and 900 KB combined limits. The server derives each file's zero-based part index from the final row order.
- The existing signoff RPCs accept a plain file array or a bundle of parts and files. They validate the whole submission and store the ordered rows with the signed action or frozen inspection request in one transaction. No new direct table access or public RPCs. A returned inspection restores part values for revision. Attach files again and sign the new submission. Reassignment preserves the evidence. Approval copies the exact rows and file associations into the published version.
- Text corrections retain the original rows and private evidence. The inspector, signed action and correction views use scoped metadata. Print and download show the selected publication with numbered parts and attachment filenames only. The external repair page never receives part or file data.

In Ardia, Bubble version-test blocked an Account user without Technician from Signoff on TEST-LB-28Q / MNT-00083. The synthetic Technician could add a row, edit its serial and see a delete confirmation. Empty rows were blocked. The [Bubble workflow](https://bubble.io/page?id=jet-organizer&tab=Workflow&name=logbook_maintenance_update&type=page&wf_item=bUBXg) creates a linked part before submission, but both unsigned trials disappeared from the form on reload. The edit form offered file upload. Web offers files from the start and persists only submitted work. No Bubble upload, final delete, signoff or release was performed. The test folio remains Open. See [local testing](local-test-mode.md#testing-parts-record).

### Internal inspections

Apply `20261229025623_maintenance_inspections.sql` after the signoff settings migration below. The migration preserves existing technician permissions. It grants no one inspection authority.

1. An Account Superadmin edits a Technician in **Users**, enables **Authorized inspector** and selects one or more **Inspector aircraft**. Only the assigned technician fleet is eligible. Removing a technician assignment also removes the corresponding inspector grant.
2. In **Settings → Maintenance signoff**, set **Inspection requirements** per action. **When required** preserves the existing explicit single-signature confirmation and lets the technician choose **Inspector required** instead. **Always** blocks single signatures, including from earlier clients. Configure **Inspector licenses** separately. A mandatory action without an eligible inspector stays blocked. Account Admins can view these rules.
3. In **Signoff**, select a different eligible inspector and choose **Sign and request inspection**. The server freezes the work and attachments. **Awaiting inspection** keeps the published state, folio and MWI count unchanged. Only one request can be pending. Editing, additional signoffs and new corrections are blocked during inspection.
4. The assigned inspector opens **Review inspection** in their own session. **Return for revision** requires a reason. The original technician can reopen **Signoff** on the **Returned** entry, revise the same action, attach files again and submit a new signature for inspection. Previous attempts remain in **Inspection history**. **Sign and approve** requires a current eligible inspector license and a fresh, distinct signature. Approval rechecks the entry versions, both assignments, licenses, revisions and policies before publishing one action with both signatures. No airworthiness release is issued.
5. Corrections to inspected work require the same two signers and an independent manager. **Awaiting inspector** remains the correction filter. The original inspection history stays separate from the effective corrected narrative.

Inspection files are private to in-scope managers and participants until the signed action is published. The published evidence follows the existing signed-action access rules. Strokes are never returned to the browser. Revoking access blocks approval. External inspectors, automatic ATA rules, notifications and releases are outside this workflow.

Ardia verified a local corrective request on TEST-LB-01 under separate synthetic Technician and Inspector profiles. After reload MNT-00081 was Closed with both names, UTC timestamps and approval history. Bubble version-test showed zero open entries and one closed fixture. The second-signature comparison uses the earlier JET-12 walkthrough. No new Bubble signatures were collected. Run `supabase/tests/maintenance_inspections.sql` on an isolated database for return, resubmission, MWI, resolution, stale credentials, revocation, dual-signed corrections and access control.

### Reassign a pending inspection

Apply `20261229032729_reassign_maintenance_inspection.sql` after `20261229025623_maintenance_inspections.sql`. Existing requests start at assignment revision zero. The migration grants no inspection privileges.

An active Account Admin or Superadmin with Maintenance access can choose **Reassign inspector** from the row menu or entry details while the entry is Open and **Awaiting inspection**. Select a replacement and give a reason of up to 2,000 characters. The replacement needs current inspection authority on this aircraft and an eligible license for the requested action. The technician, current inspector and person making the change are excluded. If no one qualifies, the inspection stays pending. Check Users, Crew documents and the account policy.

The assignment can change even after the former inspector loses access. Only the new inspector can decide. The original work, signature, evidence, folio, status and watch counts remain unchanged. Each change records both inspectors, the administrator, reason and UTC timestamp. The history is append-only. Review and reassignment share the entry lock and check the assignment revision. Reopen the entry after a stale submission. Older clients can decide only revision zero. Approved or returned inspections and corrections awaiting their original inspector cannot be reassigned.

Ardia verified reassignment on synthetic folio MNT-00082 after the initial inspector lost authority. The former inspector lost the review action, the replacement approved and the reloaded history retained the change and both signatures. Temporary local grants were removed. This is a Web extension. No equivalent Bubble reassignment was verified.

### Account policy and rollout

Apply `20261228234619_maintenance_signoff_settings.sql` after the signoff migration. Both migrations leave new accounts disabled and preserve existing grants. The card appears in **Settings → Maintenance signoff** when the settings RPC is available. An active Account Superadmin can change the current account's policy. Account Admins can view the policy and history. Other roles alone, JetOrg and Aircraft Owners have no access to the card or its data. A management role alone never authorizes a signature.

Select **A&P** or **Avionics** independently for each action. These are candidate Crew document types. The operator determines eligibility and inspection requirements. Set mandatory inspections and authorize inspector licenses separately before enabling those actions. The application cannot verify a license with its issuer or infer inspection requirements from a narrative. Other pre-existing license types remain visible and read-only. The synthetic local policy in `scripts/local-test/technician.sql` is only a test fixture.

Choose **Save changes**, review the exact additions and removals, then **Confirm changes**. An action with no authorized types is unavailable. Changes apply to new Signoff submissions, including open forms. Signed entries, evidence and the independent correction workflow remain unchanged. **View history** shows the most recent changes first, with the editor and UTC time. History starts with the first change through Settings.

The RPC derives the account and permissions from the authenticated user, serializes saves per account and rejects stale revisions. It updates `private.maintenance_signoff_policy` and appends before and after snapshots to `private.maintenance_signoff_history` atomically. Use Settings for subsequent changes so the history and revision stay current. Neither table grants direct client access.

Ardia verified that a local Superadmin could enable Avionics for Watch item, reload, revoke it and see both changes after another reload. Bubble version-test Settings opened the user profile. No equivalent account policy editor was verified there. The web policy is a product decision for JET-12. Run `supabase/tests/maintenance_signoff_settings.sql` and `supabase/tests/maintenance_signoff.sql` on an isolated database to check access, revisions, history, revocation and retained evidence.

### Persistence and verification

`maintenance_signoff_options` loads the current actor, eligible credentials, effective watch notes and ordered revision IDs. `sign_maintenance_action` locks the entry and rechecks current role, assignment, policy, document ownership, license revision, dates and expected versions. Execution must fall between the write-up or most recent watch date, whichever is later, and today in UTC. The license must cover execution through signing. The server records the authenticated signer and UTC timestamp on the immutable action version. Stale submissions fail with `40001`. Signed evidence shares the private attachment route and is retained by subsequent approved corrections. Never reuse a drawing.

In Ardia on isolated PostgreSQL 18, an unassigned manager had no Signoff action. An assigned mixed-role technician added and resolved a watch and closed another entry directly. Changing the work text cleared the signature. Both notes persisted after reload. A Technician-only profile signed a watch with a sample PNG and reopened its private preview after reload. Simultaneous watch and closure requests committed once. Run `supabase/tests/maintenance_signoff.sql` for additional coverage, including access revocation, invalid files, corrected watches, repeated signatures and unchanged counters.

The prior Bubble walkthrough in JET-12 exercised the watch and resolution path and accepted empty pads. Web requires a fresh signature for every action. Only the previous Closed fixture was visible on reinspection. No additional Bubble signoff, deletion or real signature was performed. Direct closure in Bubble and hosted deployment remain unverified.

## FC Deferral and DMI in local test mode

[JET-40](https://linear.app/jetorg/issue/JET-40) adds `20261229040631_maintenance_fc_deferral.sql` after the reassignment migration. Only the isolated test database grants the two new RPCs to authenticated users. Both functions check for its bootstrap marker. The application also requires a verified local test session. Hosted deferral and resolution remain disabled pending operator validation.

- An assigned Account Pilot with a current type rating and a valid Private, Commercial or ATP license can open **FC Deferral** on an Open entry, including one under watch. Pending corrections and pending or returned inspections block submission. Management access alone is insufficient.
- Record the MEL reference, transfer number, reason, advisor, single-signature confirmation and a fresh pilot signature. Attachments are optional and private. Internal guidance uses another assigned technician and a current A&P or Avionics credential. External guidance captures a name and license without granting access. The entry lock and effective version list protect against stale writes.
- Test intervals start on the discrepancy date. A takes a positive whole number of calendar days. B, C and D use 3, 10 and 120 days respectively. A deadline before today cannot be signed. An outstanding DMI becomes **Expired** on the next UTC date and remains visible. These assumptions do not establish operational authority or MEL policy.
- The original folio becomes Closed with an outstanding DMI. Independent MWI notes remain read-only and counted. Deferral does not issue a release, change aircraft readings, alter numbering or reschedule maintenance. A signed correction may revise the narrative while preserving the original deadline and supporting details.

In Ardia, the Bubble version-test reference was already Closed. Earlier JET-12 observations covered the Pilot form and category examples without submission. In local Web, Alex Morgan created MNT-00083 on TEST-LB-01, previewed A and B, tested blank signature rejection and signed B with synthetic internal guidance. Reload and reopen preserved Closed/DMI, the January 1, 2027 deadline and signed details. Closed/DMI filtering retained fleet totals. Local SQL tests cover external guidance, concurrent state changes, access revocation, private evidence, independent MWI and correction history. Bubble submission and live operator policy remain unverified.

## Resolve DMI in local test mode

[JET-41](https://linear.app/jetorg/issue/JET-41) adds `20261229042244_maintenance_resolve_dmi.sql` after FC Deferral. An assigned Technician can select **Resolve DMI** from the list or detail of a Closed entry with an active, signed FC deferral. The form shows the saved deferral and accepts the work date, corrective work, optional private files and a fresh signature. Dates run from deferral through today in UTC. An expired DMI remains eligible for resolution.

- The existing **Corrective action** policy controls technician licenses and inspection. The database checks assignment, credentials, execution date and current versions under the entry lock. A pending correction blocks resolution. An ordinary corrective signoff cannot resolve a DMI.
- A single signature requires explicit confirmation. A requested inspection keeps the DMI and deadline active until an independent inspector approves. Reassignment retains the original signature. After a return, only the signing technician can resubmit for inspection. Each request identifies the exact deferral version.
- Success appends one `resolve_dmi` action, removes the active deadline and decreases the DMI total. Closed count, folio, aircraft readings, historical deadline, pilot signature and any independent MWI remain unchanged. There is no release. Resolving an independent watch on a Closed entry remains outside this workflow.

In Ardia, Casey Lane resolved the synthetic MNT-00083 on TEST-LB-01. Reload showed three Closed entries, zero outstanding DMIs and both signed actions with the original deadline. Bubble version-test had no active DMI for a direct comparison. Run `supabase/tests/maintenance_resolve_dmi.sql` in isolation for expired items, overlapping watches, access checks and two signatures. Without the local bootstrap marker the suite verifies that resolution is blocked.

## Airworthiness release in local test mode

[JET-44](https://linear.app/jetorg/issue/JET-44) adds `20261229045024_maintenance_airworthiness_release.sql` after Resolve DMI. This is an isolated training workflow. The operator still needs to confirm authority, credential types, required evidence and release conditions. Hosted roles receive no execution grants for the release RPCs.

- An Account Technician needs the aircraft assignment, a separate grant in `private.maintenance_release_authority` for that assignment and a current A&P credential valid on the release date. Removing the assignment revokes the grant. Neither management access nor inspection approval implies release authority.
- Eligible corrective signoffs default to **No**. **Yes** collects the inspection type and continues to a separate release form after saving the signed work. Canceling the second step leaves the work Closed. Eligible users can also open **View → Airworthiness release**, including after independent inspection approval or DMI resolution.
- The work must be an effective signed corrective action or DMI resolution. Open, voided, already released, active DMI (including expired), remaining MWI, pending correction and pending or returned inspection cases are blocked. A release date can range from the work date through today in UTC. The station defaults to the effective report station and can be changed for the release alone.
- **Sign and release** requires a fresh signature. The database locks the folio, checks current versions, authorization, assignment and credentials, then appends one read-only action. It records the inspection type, station, release date, signer, credential snapshot, UTC signature time and exact work version. History follows the original work reference even after a later narrative correction. The **Released** indicator leaves Closed, counters, aircraft readings and scheduling unchanged.

In Ardia, Bubble version-test defaulted to No and displayed a text field for Yes in Add new entry. Canceled without submission. The JET-12 walkthrough recorded the same controls in Signoff. Web limits the decision to signed work and requires a separate signature. The isolated MNT-00084 walkthrough verified No, Yes, type transfer, blank signature denial, cancellation, reopening, a different release station and both signed actions after reload. No operational release or Bubble release was submitted.

Run `supabase/tests/maintenance_airworthiness_release.sql` and `supabase/tests/maintenance_resolve_dmi.sql` in isolation for authorization, revocation, stale work, inspection, correction and overlapping flags.

## Request correction

Apply `20261228203513_maintenance_corrections.sql` after the edit migration. Open **View → Signed actions** on an entry with a signed watch, deferral, corrective action or DMI resolution. This workflow corrects the narrative of one existing signed action. It preserves the original report, action order, evidence, category, deadlines, technical fields, folio and counters. It cannot create a signoff, close an entry or grant or edit a release.

1. The original signer chooses **Request correction**, edits the text, gives a reason and signs again. Editing the text or reason clears the pad. Use a pointer or focus the pad and use Space and the arrow keys. **Sign and request** records explicit confirmation. A signed watch follows the same process while the entry is Open.
2. If the original action had an inspector, the same person signs the frozen proposal under **Inspect correction**. The list shows **Awaiting inspector** until that step is complete.
3. Under **Pending review**, an independent Account Admin or Superadmin opens **Review correction** to compare the two versions. Approval publishes exactly that proposal. Rejection requires a reason. Neither signer can review. An outdated proposal can still be rejected to unblock a new request.
4. Expand **Correction history** under the action for the before and after text, reason, actors, decision and UTC times. In-scope readers see approved changes. Only the signers and in-scope managers also see pending and rejected content. The list carries the workflow status separately from Open, Closed, MWI and DMI.

### Signing and authorization

`maintenance_corrections` resolves the signed actions on demand. `request_maintenance_correction`, `inspect_maintenance_correction` and `review_maintenance_correction` lock the entry before checking live scope, revision and action order. They use the authenticated identity and server timestamps. The database binds new evidence to the immutable proposal UUID, including the role, credential snapshot and stroke coordinates. It rejects blank or malformed paths and exact coordinate reuse by that signer. Neither strokes nor credential records are returned by the read API.

The existing signed action identifies the responsible signer and license. Require a current assignment for that role, including a type rating for Pilot, and one matching Crew license valid on the UTC day. The original inspector must still have Technician scope. Where a prior credential snapshot exists, also match its record, type and authority. Approval rechecks both signers and their license revisions. A manager role alone never authorizes signing. Operator authorization for original signoffs, replacement signers and imported credentials still needs verification. Drawing a mark is not external verification of a person's credentials.

### Verification

In Ardia on isolated PostgreSQL 18, a synthetic assigned Technician opened a signed watch, attempted a blank signature, drew a keyboard test mark and requested a correction. The original text remained effective. A different Account Superadmin filtered by Pending review, checked the rejection form, approved the proposal and reopened it after reload. Version 2 retained the folio and Open + MWI. History showed both values and identities. Concurrent submissions yielded one proposal. Concurrent approval and rejection yielded one decision. Both stale attempts returned `40001`.

Run `supabase/tests/maintenance_corrections.sql` for rejection, dual signatures, revocation, stale context, signed deferral and isolation. Correction tests use synthetic original signoffs. Bubble version-test showed the prior Closed fixture. The earlier JET-12 walkthrough exposed direct editing of signed notes there. Web requires an independent decision. No real signatures, Bubble edits, releases or deletions were performed.

## Print Logbook and Download PDF

[JET-42](https://linear.app/jetorg/issue/JET-42) adds `20261229051127_maintenance_print.sql` after `20261229045024_maintenance_airworthiness_release.sql`. Apply the migration before enabling the web changes on a hosted database. It grants read operations only. It does not enable operational deferrals or releases.

Choose **Actions → Print Logbook** on a discrepancy row or **Print Logbook** in the entry details. The latest published revision opens first. **Revisions** selects the whole folio as of an earlier publication. Each original action, report edit or approved correction advances the document revision. The version in each section identifies the effective version of that action. Pending and rejected proposals and unsigned inspection requests are excluded. A void marks even historical copies. Revisiting a document uses the current account logo or name and the recorded aircraft and signer details.

The US Letter PDF shows the folio, ATA, station, report, chronological work, MWI and DMI details, signatures, credentials, UTC timestamps and any separate airworthiness release. Closing work alone prints **Not issued**. Parts and tools appear under the corresponding signed work. The blank section remains on folios without parts. Evidence is listed by filename only. The signature image comes from a monochrome print mask. The document RPC omits drawing coordinates, credential record IDs and attachment bytes. Printing and downloading use the same preview bytes and have no tracking, email or signing side effects.

`maintenance_print_history` and `maintenance_document` check the current aircraft and account through `maintenance_scope` for every revision. The private, uncached document route verifies the session, folio, selected revision and latest publication. Print and download repeat that check via HEAD. Reopen the preview after a new publication or a failed check. Access changes cannot recall a file already saved.

The Bubble version-test preview for the amended TEST-LB-28Q / MNT-00082 showed ATA 33-20, the revised report, signed watch and corrective work, DMI fields, parts and tools and the release area. Its download control produced no verifiable local file in Ardia. The web comparison used the Bubble form and the actual locally downloaded web PDF. No tracking submission or physical print was performed. See `supabase/tests/maintenance_print.sql`, `tests/maintenance-print.test.mjs` and [local testing](local-test-mode.md#testing-print-logbook).

## Send to maintenance tracking

[JET-46](https://linear.app/jetorg/issue/JET-46) adds `20261229054522_maintenance_tracking.sql` after the print migration. In **Print Logbook**, Account Admins, Superadmins and assigned Technicians can send the current published revision of a non-void folio. Pilot access alone permits printing only. Signing, inspection, release and external delivery are independent. Sending never updates the folio or its counters.

Review the aircraft's tracking address, optional additional address (CC), subject and filename. Identical addresses are collapsed. There is no recipient override or BCC. The server renders the publication again with a stable creation date and compares its SHA-256 digest with the preview. It attaches only that PDF. Private evidence files stay in the app. Changed recipients, publication, scope or delivery history require a fresh review.

The Bubble development editor's [Submit and Send workflow](https://bubble.io/page?id=jet-organizer&tab=Workflow&name=logbook_maintenance_update&type=page&wf_item=bUFaz0) used SendGrid, a maintenance email input, a fixed BCC and the entry's documents. The web flow deliberately separates sending from saving, uses the configured email and optional CC, omits the fixed BCC and limits the attachment to the confirmed logbook. Bubble was inspected without sending.

The database locks the entry while reserving the request and checking the last reviewed attempt. Concurrent confirmations from the same history can reserve only once. The lock is released before contacting SendGrid. An immutable attempt records the actor, UTC time, revision and addresses. The existing delivery ledger records the outcome. A [SendGrid 202](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send) means accepted for processing. A rejection allows a reviewed retry. A timeout, ambiguous response or missing result after two minutes is unconfirmed. Check the provider before explicitly resending. No automatic retries or delivery webhooks are enabled.

### Hosted setup

Apply the migration under [JET-26](https://linear.app/jetorg/issue/JET-26) and verify server-only access to the reservation and outcome RPCs. Set server-only `SUPABASE_SECRET_KEY`, `SENDGRID_API_KEY` and a verified `MAINTENANCE_TRACKING_FROM`. Set `MAINTENANCE_TRACKING_ENABLED=true` only in the intended environment after reviewing the aircraft addresses. Verify with controlled recipients before operational use. Unconfigured delivery stays disabled. Test profiles always use the isolated [local outbox](local-test-mode.md#testing-maintenance-tracking).

## Send for repair

[JET-82](https://linear.app/jetorg/issue/JET-82) adds `20261229060734_maintenance_repair.sql` after the tracking migration. The Bubble [menu](https://bubble.io/page?id=jet-organizer&tab=Design&name=Menu+-+logbooks+maintenance&type=custom) shows **Send for repair** for Open or DMI entries. Its vendor dropdown searches the current account by company name and the technician email starts blank. The [send workflow](https://bubble.io/page?id=jet-organizer&tab=Workflow&name=Menu+-+logbooks+maintenance&type=custom&wf_item=bUAgH0) uses SendGrid with the discrepancy, link and code. The comparison used the editor and prior role walkthroughs. No Bubble email was sent.

Open the row menu or **View → Send for repair**. Account Admins and Superadmins, assigned and type-rated Pilots and assigned Technicians can request repair within their current Maintenance scope. This includes Open with MWI and Closed with an outstanding DMI. Resolved, closed without DMI and voided entries cannot send. Select an account vendor, enter one technician email and review the message before confirming. A repair email has no PDF, private attachments or hidden copy. Tracking email, signed work, aircraft counters and operational status are independent.

The server checks the current publication, vendor and last reviewed attempt under the entry lock. The immutable request and delivery outcome retain the sender, UTC time, revision, company and destination. **Sent for repair** records provider acceptance of the current revision. Local captures show **Repair simulated**. History stays available after closure and after a new revision clears the indicator. Review any unconfirmed result before resending. Only a successful replacement invalidates an earlier accepted link for the same publication.

The public `/repair` page receives the random link token in the URL fragment. Only the code submission goes to the server with that token. The database stores digests and allows five incorrect eight-digit codes per link. Access expires after 72 hours and fails if the publication changes, the sender loses scope, the vendor is no longer in scope or the report becomes ineligible. The link and code travel together in the same email. Anyone who has that email can read the shared fields during the validity window. The page exposes only the registration, folio, report date, station, ATA and discrepancy text. It offers no account access, file retrieval, signing or edits.

### Hosted repair setup

Under [JET-26](https://linear.app/jetorg/issue/JET-26), apply the migration and import the account's vendor names into `private.repair_vendors` with the correct account IDs. This narrow lookup is the only vendor data required until the full vendor directory migrates. Verify the service-role grants and configure the trusted HTTPS `APP_URL`, server-only Supabase secret, SendGrid API key and verified `MAINTENANCE_TRACKING_FROM`. Use the independent `MAINTENANCE_REPAIR_ENABLED` opt-in for a controlled staging test before operational rollout. Verify the fragment survives the recipient's email client and that the old link fails on resend. No external technician writes are included.

## Discrepancy list

Open the three-dot **Actions** menu on a row or mobile card for **View**, **Print Logbook** and any available edit, inspection, deferral, signoff, DMI resolution and repair actions. The detail dialog keeps its direct actions.

Open Flight Ops → Logbooks → Maintenance at `/app/logbooks/maintenance`. The route requires the same active Account session as the Maintenance link. The authenticated `maintenance_logbooks` RPC separately checks the role-specific scope for every row. A user with no visible reports sees an empty state. A missing database function displays an update notice.

Open, Closed, MWI and DMI totals reflect the full authorized result before search, filters and pagination. A discrepancy can count toward multiple indicators. Voided reports remain searchable without contributing to the totals. Closed/DMI entries retain the outstanding DMI badge and date. Only the local FC Deferral test workflow evaluates expiry.

The aircraft filter uses the registration at report time. Search includes the full discrepancy, folio, reporter, registration, aircraft type, station, ATA, status and dates. View shows the report with historical aircraft details. The detail includes historical readings and authorized attachments. The server omits role flags and file content from the list. The current RPC returns all authorized summaries, so filtering and pagination run in the browser.

Ardia verification used an isolated PostgreSQL 18 cluster with seven synthetic reports on two aircraft. Account Superadmin saw seven. Pilot saw six and only the assigned registration. Aircraft Owner had no link and the direct route returned 404. The review covered pagination, DMI after closure, stable totals, combined filters, reset and ATA search. Bubble's test list was inspected read-only. Export and operator-specific expiration rules are separate work.

## Technician aircraft in Users

Apply `20261228142609_directory_technician_aircraft.sql` after the maintenance model. The picker appears when `user_directory` returns `canAssignTechnicianAircraft` for an Account directory manager editing or inviting an Account technician. Admins cannot edit Superadmins or read their technical assignments. JetOrg, Aircraft Owner and read-only sessions receive no technical assignments.

The picker uses the account fleet independently of pilot ratings. Search by registration, type or owner. Bulk actions affect only the current matches. A technician may have zero assigned aircraft. Removing the role revokes its assignments and preserves maintenance history.

The directory sends `technicianAircraft` separately from pilot `aircraft`. Omitting the field preserves existing assignments while an explicit empty array revokes them. Edits check the profile revision and commit both sets with the profile and roles. Invitations validate the selection at reservation and again when Auth inserts the user. The trigger uses the stored invitation actor and details.

In Ardia, the existing Bubble test technician's edit page showed the role without a dedicated aircraft picker. The Web picker makes this scope explicit. On localhost, an Account Superadmin assigned and cleared a temporary technician's registration and reopened the profile after each reload. The invitation form was checked without sending email. Run `supabase/tests/directory_technician_aircraft.sql` to verify reservation, Auth insertion, isolation, rollback, stale edits and role removal. Hosted email delivery and Bubble invitation persistence remain unverified.

## Numbering and history

The aircraft row lock serializes report issuance and captures readings before the maintenance counter advances. Identical retries by the same reporter on the same aircraft return the original ID. Conflicting retries fail. A new Web aircraft configured with 81 starts at MNT-00081. Before importing Bubble data, reconcile the last used counter and all prior issued numbers, including voids. Set the next unused serial to at least the highest used number plus one. Neither reporting nor review posts flight hours, landings, engine or APU cycles, fuel or a scheduled maintenance date.

An Open report can have a watch. A corrective action closes the report and ends the watch. A deferral closes the original discrepancy while keeping a separate DMI flag and deadline until resolution. Release is a separate action. Expiration must use the approved operator policy. The schema does not infer a cutoff from the Bubble example.

A proposal references the same action and the next version. Only one proposal per entry can be pending. An independent in-scope manager can decide the unchanged proposal. Rejection requires a reason. A newer action prevents approval against stale context. Signed corrections require new evidence. The correction workflow checks stroke structure, signer identity and the credential on file. Initial signoff and operator authorization remain separate.

## Remaining boundaries and verification

Hosted clients cannot yet initiate deferrals, issue releases or void entries. Implement those workflows only after confirming the outstanding licensing, DMI, release and void policies in JET-12. Use one transaction per action and its original version. Lock the entry before appending a new action. Recheck all permissions at the server boundary as well as in the database.

Run `supabase/tests/maintenance_logbooks.sql` against an isolated migrated PostgreSQL database. It rolls back its test records. The report and assignment checks use authenticated RPCs. Technical events and review checks use private fixtures to exercise database invariants. The separate concurrency check submitted three parallel reports with two request IDs against the local seed. It produced MNT-00081 and MNT-00082 once each and left FLT-00041 unchanged.
