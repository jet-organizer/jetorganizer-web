# Aircraft logbooks

[Tracking issue JET-11](https://linear.app/jetorg/issue/JET-11) · [Access rules JET-6](https://linear.app/jetorg/issue/JET-6)

## Flight order · [JET-91](https://linear.app/jetorg/issue/JET-91)

**Date (UTC)** shows the newest flights first. The table uses the actual flight date and OUT time, falling back to the scheduled date and the scheduled UTC clock for missing values. The clock can be an arrival reference on a planned leg. A flight crossing midnight stays on its OUT date. For example, the reviewed Bubble history for December 28 places FLT-00042 (23:42 UTC) above FLT-00041 (00:00 UTC) in descending order.

The two source flights have different times. For ties, Web uses registration, numeric logbook number, origin, destination and route key. In descending order a missing clock follows known times on that day, and an unnumbered leg follows numbered flights at the same time on the same aircraft. Ascending order reverses these comparisons. Indistinguishable ties keep their input order.

The list sorts all authorized rows before pagination. Date display and search stay date-only. The database response order, imported IDs, snapshots and counters are unchanged.

## Record a flight

Open **Flight Ops → Logbooks → Aircraft**. Open the three-dot **Actions** menu on a scheduled leg and choose **Fill logbook**. The same menu shows **Continue**, **Review** or **View** depending on the leg and your access. **Save draft** preserves partial inputs, including APU and fuel readings. Reopen it with **Continue**. Select the pilot flying at landing, enter the actual UTC date and day/night counts, and choose **Review changes**. Check the totals before **Close logbook**.

| State | What it means | Permitted next step |
| --- | --- | --- |
| Pending | Scheduled leg without a submission | Save a draft or close |
| Incomplete | Draft without a number or credit | Continue editing or close |
| Filled | First confirmed version | Request a correction or void |
| Amended | Approved replacement version | Request another correction or void |
| Voided | Credit reversed, history and number retained | View only |

## Correct or void

1. Open **View → Correct logbook**. Change the affected fields and enter a reason.
2. Review the original and proposed values and their impact. **Request correction** keeps the current version in effect.
3. An authorized manager opens **Review**. **Approve correction** applies the stored proposal. **Reject** requires a reason and leaves the effective version unchanged. Only one request can be open per leg.
4. For a duplicate or invalid entry, use **Void logbook** after resolving open requests. Review the reversal, enter a reason and confirm. A void is terminal.

**Version history** retains draft saves, closures, proposals, approvals, rejections and voids with the actor, UTC timestamp, values and applicable reasons. Closure creates v1. Approval and void each advance the version. A pending review or rejection leaves it unchanged. Permanent deletion and in-place edits of closed data are unavailable through the app and RPCs.

## Access

| Action | Pilot | Admin or Superadmin |
| --- | --- | --- |
| Save a draft, close, request correction | Own eligible crew assignment | Within scope |
| Approve or reject | No | Within scope |
| Void | No | Within scope |
| Permanently delete | No | No |

The database checks the live Scheduling session, account and owner, aircraft registration, current type rating, crew and directory rules. A pilot sees assigned registrations and can only credit themselves. Managers can save a draft without an eligible pilot. Once a pilot is credited, management rights must cover that pilot. Approval also rechecks the proposed pilot. A manager can approve their own request. Mixed roles inherit the existing directory restrictions. The JetOrg development preview grants no logbook access.

Other viewers retain the Scheduling scope without mutation rights. PIC/SIC assignments alone do not create credit. A leg currently credits one explicitly selected pilot. Additional crew remain on the flight.

### Returning through browser history · [JET-92](https://linear.app/jetorg/issue/JET-92)

Back or Forward into Aircraft Logbooks hides the previous dashboard and reloads the current URL. This runs the existing server checks for both navigation and flight data before showing the list again. The browser also hides the page before freezing it in its back/forward cache. This targeted reload resets transient client state such as filters and open dialogs. Save a draft before leaving the page.

To verify, use an assigned and rated Account or Aircraft Owner pilot with Dispatcher. Open the list and a private PDF, then go Home. In a separate test session remove Pilot while retaining Dispatcher. Back must show the not-found page, and Home must omit Logbooks. Repeat with Forward. If only the aircraft assignment is removed, the menu stays available and the former aircraft disappears. In either case, the old PDF link must fail. With unchanged permissions, the authorized list and document remain accessible. A failed list request must never fall back to earlier rows.

## Posting rules

- The flight date must be today or earlier in UTC. Closure requires a pilot, all four nonnegative takeoff and landing counts and at least one landing.
- Optional OUT, OFF, ON and IN readings use 24-hour UTC time. Supply all four or omit them. One midnight rollover is supported for a block under 24 hours. Block time equals IN minus OUT. Airborne time equals ON minus OFF. Only airborne time advances the airframe and installed engines. Omitted times contribute zero minutes.
- Review, details and history show block and flight durations in HH:MM and decimal hours. The app rounds decimal hours to two places for display. Postings use whole minutes, so a displayed 0.23 h adds exactly 14 minutes for a 14-minute flight.
- Each new closure posts the total day and night landings, one cycle per installed engine and any recorded APU minutes and cycles. The aircraft counter advances once. Maintenance numbering stays independent.
- When fuel readings are present, the closing balance equals Fuel on. A negative resulting balance on amendment or void aborts the transaction. See [Fuel management](#fuel-management-in-fill-logbook--december-28-2026-utc) for uplift, correction and receipt rules.
- Approval applies the difference between the effective and proposed values. Voiding subtracts only the latest effective contribution. Later flights and independent adjustments remain included. Pilot activity and landing currency read the effective rows directly. Manual internal activity for the same pilot, type and day blocks duplicate credit. External activity is additive.
- The database locks the aircraft and serializes activity changes. A stale revision fails before a second posting. Refresh after a concurrent change. Plan edits invalidate open draft forms. Completed entries retain their crew and route after schedule removal.

## Migration and verification

Apply `20261228005158_logbook_amendments.sql` and then `20261228035000_logbook_fuel.sql` before deploying the matching web application. The previous create/edit/delete RPC operations are retired. Existing completed activity becomes Filled v1 with an import snapshot. It keeps its original pilot credit, has no invented flight number and never adjusts historical aircraft totals. History prevents cascading deletion of the account while logbooks remain. A pilot profile deletion retains the original pilot ID and snapshot.

The Bubble version-test AT45 run confirmed Pending → Incomplete → Filled. Two landings with 18 block minutes and 12 airborne minutes added 12 airframe minutes and one cycle per engine. Aircraft numbering advanced from FLT-00041 to FLT-00042 while MNT-00081 stayed unchanged. Bubble accepted a pilotless closure, lost APU and uplift date on draft reopen, displayed a shifted uplift date and left a Filled row without a registration after aircraft deletion. The approved Web workflow requires a pilot at closure and keeps versioned corrections and voids.

Run `node --experimental-strip-types --test tests/*.test.mjs` and run `supabase/tests/aircraft_logbooks.sql` against an isolated migrated PostgreSQL database with the airport catalog. The SQL suite rolls back its fixtures. It covers real role checks, eligibility, overlap, stale approvals, pilot reassignment, later postings, repeated routes, schedule removal and terminal voids.

Local Ardia verification used a simulated Account administrator with the real PostgreSQL functions. A pilotless draft survived reload, closure required a pilot, the correction changed two landings to three and voiding preserved LOG-00012 with all three versions. Hosted Auth, Aircraft Owner browser sessions, individual engine overrides and print preview were outside this run. The later fuel test covers local receipt uploads, uplift dates, conversions and correction thresholds.

## Paired flight test · December 28, 2026 UTC

Ardia was used to create [TEST-LB-28Q in Bubble version-test](https://app.jetorganizer.com/version-test/logbook_edit_view/1798427788238x707243432875393000) and repeat the flight on the matching seeded leg of [TEST-LB-01 in local test mode](http://localhost:3000/app/logbooks/aircraft). Both AT45s started with the same counters. Search for the registration as older Bubble test records also use FLT-00041. The recorded remark is `JET-11 QA 28Q - KMIA KFLL night comparison`.

The test used KMIA → KFLL, 32 NM, OUT 00:00, OFF 00:08, ON 00:28, IN 00:34 UTC, one night takeoff and one night landing. Both entries progressed from Pending to Incomplete to Filled. Each draft was reloaded before closing. Final values were checked in Bubble App Data (development) and local PostgreSQL.

| Measurement | Before | Bubble stored | Web stored |
| --- | --- | --- | --- |
| Block / airborne minutes | — | 34 / 20 | 34 / 20 |
| Airframe hours and minutes / landings | 100:15 / 70 | 100:35 / 71 | 100:35 / 71 |
| Engine 1 / cycles | 90:10 / 61 | 90:30 / 62 | 90:30 / 62 |
| Engine 2 / cycles | 80:20 / 52 | 80:40 / 53 | 80:40 / 53 |
| APU / cycles | 30:25 / 40 | 30:42 / 41 | 30:42 / 41 |
| Fuel on board (lb) | 3,000 | 3,010 | 3,010 |
| Next flight / maintenance number | FLT-00041 / MNT-00081 | FLT-00042 / MNT-00081 | FLT-00042 / MNT-00081 |

- Bubble offered no crew for the new aircraft and allowed closure without a pilot. Web accepted a pilotless draft and blocked review until Alex Morgan was selected. Pilot activity contained exactly one logbook entry with one night takeoff and one night landing after a local database restart.
- The Bubble draft reopened with blank APU inputs and uplift date and both night switches off. Those inputs were restored before closure. Web retained all 13 entered values, including both night counts and APU usage. Web recorded a draft and a single v1 closure. The next comparison used the second local leg, KFLL → KOPF.
- Bubble converted 100 GL to 670 lb. At the time, Web required entering 670 lb directly. The two readings were 3,670 and 3,010 lb, giving 660 lb used and a net gain of 10 lb. The December 28 uplift date appeared as December 27 in Bubble's closed view and development editor. The fuel update below adds both capabilities to Web.
- Bubble's aircraft editor displayed 80:04 for engine 2. App Data confirmed 80 hours and 40 minutes, matching Web. Both night switches appeared off in Bubble's closed view even though the stored night landing flag was yes. The Bubble night takeoff flag was not independently verified.
- These synthetic records remain available for comparison. No corrections, voids or deletions were applied to this pair. Hosted tenant sign-in, receipt upload, print preview and pilot credit in Bubble remain unverified for this scenario.

## Fuel management in Fill logbook · December 28, 2026 UTC

Open **Flight Ops → Logbooks → Aircraft → Actions → Fill logbook → Fuel management**. The local test account has a new Pending leg on TEST-LB-01 from KOPF to KMIA. The previous leg, FLT-00042, is available under **View**.

- Enter the uplift amount in the aircraft unit, US gallons (GL), imperial gallons (IMP GL) or liters (LTS). Record the calendar date for a positive uplift before closing. Drafts preserve the amount, original unit and date. Enter both readings in the aircraft unit or omit fuel entirely.
- Fuel used equals Fuel off minus Fuel on. Correction equals the starting balance plus converted uplift minus Fuel off. Readings that imply negative usage block closure. A negative correction shows a warning. Only a correction above the aircraft's configured limit requires a cause. For a 200 lb limit, 200 passes and 201 requires a cause.
- Causes match Bubble's Long APU Usage, Long Taxi, Maintenance Engine Run and Unknown. An optional engine run estimate explains the discrepancy and is never deducted again.
- **Approved posting rule.** Fuel on becomes the balance at close. Drafts and unapproved requests do not post. Approval applies the difference from the effective version. Voiding reverses only the latest contribution. Both preserve later postings. PostgreSQL recomputes the conversion and correction, checks the submitted starting balance under lock and preserves prior accounting for old entries.
- **Approved conversion fix.** Bubble returned 38.80 lb for 100 IMP GL. Web returns 804.64 lb using 6.7 lb per US gallon, 4.54609 L per imperial gallon and 3.785411784 L per US gallon. The result is rounded once to two decimal places. For 100 GL and 100 LTS the results are 670 and 177 lb. KG uses 0.45359237 kg per lb. GL aircraft use volume only. See [NIST conversion factors](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b8).
- **Receipts.** Attach multiple JPG, PNG or PDF files up to 150 KB each and 900 KB per save. Private downloads follow the same account, owner and assigned-aircraft scope as the logbook. Removing a file excludes it from the new version. Earlier snapshots retain their evidence.

### Paired fuel test

[Bubble version-test · TEST-LB-28Q](https://app.jetorganizer.com/version-test/logbook_edit_view/1798429269845x934666564838883300) and [local Web · TEST-LB-01](http://localhost:3000/app/logbooks/aircraft) both closed FLT-00042, KFLL → KOPF, 24 NM, 23:42 / 23:44 / 23:56 / 23:58 UTC. The reference is `JET-11 FUEL-28Q - correction and maintenance`.

Both started at 3,010 lb. Adding 100 US gal gave 670 lb. Fuel off was 3,450 lb, Fuel on was 3,000 lb, usage was 450 lb and the correction was +230 lb. Maintenance Engine Run had a 180 lb estimate. Both ended at **3,000 lb** with FLT-00043 next and MNT-00081 unchanged. Bubble had no available pilot. Web credited Alex Morgan.

In Ardia, the Web draft survived a reload with the original December 28 date. A local sample PDF opened in the preview after reload and was removed before closing. The closed entry was reopened and checked against PostgreSQL. Bubble receipt upload and hosted end-to-end verification remain untested.

**Hosted Supabase · December 28, 2026 UTC.** Applied `20261228035000_logbook_fuel.sql` to Jet Organizer production after the amendments migration. The remote migration history matches the repository, including the exact fuel SQL. Aircraft logbooks, landing currency, pilot aircraft assignments and scheduling passed in rollback transactions before and after deployment. The tests left no aircraft, logbooks, history rows or receipts. Receipt RLS is enabled, anonymous execution is denied and authenticated downloads are restricted to the visible logbooks. Security and performance advisors reported no new warnings. The matching frontend release and a hosted browser test are still pending.

## Aircraft Trip Logbook · Print and PDF · December 28, 2026 UTC

Open **Flight Ops → Logbooks → Aircraft → View** on a numbered flight. The first view shows a US Letter landscape sheet based on the Bubble example. **Print** opens the system print preview. **Download PDF** saves the same document using the registration, flight number and version. Use **Details & history** for evidence, corrections and voids. An open proposal goes to Review first. **Trip logbook** there shows the current approved version.

- The sheet includes the permitted account or owner logo with a name fallback, aircraft, trip crew, pilot at landing, owner, UTC times, landings, uplift, corrections, consumption, airframe, three engine columns, APU, passenger names and remarks. Unknown values and untracked propeller hours use a dash. Long manifests and remarks continue on numbered pages.
- New closures capture the starting counters, serial, crew and passenger names in the same transaction as the posting. Amendments use the original opening figures and the effective flight data. Voided copies are clearly marked. No passenger contact information, documents, receipts or proposed edits appear in the PDF.
- The private document endpoint checks the current revision and the same scope as the aircraft logbook list. Drafts, unnumbered imports and obsolete revisions have no printable sheet. Historical records without verified opening figures omit the unknown values. The two synthetic TEST-LB-01 comparison records were populated locally using their documented starting counters.
- Ardia verified **FLT-00042**, preview zoom, a one-page print dialog, an 18 KB PDF download and navigation back to version history. The print job was canceled. Poppler verified the rendered output, including a three-page stress case. The logbook SQL suite, 74 Node tests, type check, lint and production build passed.

Apply `20261228042237_logbook_print.sql` after the fuel migration and before releasing this frontend. The print migration has been applied only to the isolated local database. Hosted printing and physical printer output remain unverified.

## Imported flight history · JET-89

[First delivery of JET-32](https://linear.app/jetorg/issue/JET-89) covers two closed, unattributed flights on the [JET-88 aircraft](https://linear.app/jetorg/issue/JET-88). The isolated aircraft already included both flights. Running the normal close operation again would duplicate its postings.

An imported flight keeps its number, verified opening balances, actual readings and one import snapshot. Its audit actor identifies the local importer. No pilot is credited. The existing list, history and trip sheet use the usual account and owner scope. Imported rows are immutable, and new closures still need an eligible pilot. A source landing total can be known even when its day/night split is missing.

### Reproduce the local comparison

Use the private Unix socket and the isolated `jet88_aircraft` database prepared for JET-88. Apply `20261230225032_preserve_bubble_flight_history.sql` there before the first run. The script accepts only this local test database, the TEST-LB-28Q AT45 and the two previously reconciled number series. It creates no public import endpoint.

```sh
node --experimental-strip-types scripts/aircraft-logbooks/import.mjs "$REVIEWED_FLIGHTS" "$AIRCRAFT_MAPPING"
```

The inputs are private JSON files. The mapping contains `account`, `owner` and `aircraft` pairs of original Bubble ID and local UUID. The reviewed file contains the source aircraft ID, next flight and maintenance numbers, and contiguous flights in ascending order. See the [synthetic example](../tests/imported-flights.test.mjs) for the exact fields. Enter opening counters as pairs of seconds and landings or cycles. Normalize flight clocks to UTC and retain the source's calendar date for fuel uplift. Verify the original ID, relationships and empty pilot field before recording a null pilot. Keep original records, mappings and generated documents outside Git.

[Preparation](../scripts/aircraft-logbooks/history.mjs) checks elapsed time, fuel arithmetic and the continuity of opening balances. The [transaction](../scripts/aircraft-logbooks/import.sql) locks the aircraft and checks closing readings and both next numbers. An identical retry preserves the same revisions. A conflicting source record or stale target aborts the batch. Reopen the list and both documents, compare the aircraft row before and after, then verify zero credited activity for these flights.

### December 30, 2026 verification

| Flight | Route | Block / airborne | Fuel before / after (lb) | APU | Landing |
| --- | --- | --- | --- | --- | --- |
| FLT-00041 | KMIA → KFLL | 0:34 / 0:20 | 3000 / 3010 | 17 min, 1 cycle | 1 night |
| FLT-00042 | KFLL → KOPF | 0:16 / 0:12 | 3010 / 3000 | Unrecorded | 1, split unrecorded |

Ardia inspection used Bubble development App Data and linked Flight Legs. The first logbook's destination was empty. Its linked leg confirmed KFLL. Both flights occurred on December 28 UTC. Both stored uplift dates were December 27. Neither record supplied verified takeoff counts. The second flight's 230 lb correction included an estimated 180 lb maintenance run, with no extra deduction.

The local Web client read both records and their PDF data after reconnecting. Another account could access neither. The aircraft remained at 100:47, 72 landings, engines 90:42 and 80:52, APU 30:42 and 3000 lb. FLT-00043 and MNT-00084 remained next. [JET-32](https://linear.app/jetorg/issue/JET-32) retains the two-owner and pilot checks and the next eligible leg. No hosted import was performed.

## First flight after import · JET-90

On December 30, 2026, [JET-90](https://linear.app/jetorg/issue/JET-90) compared Bubble version-test with an isolated PostgreSQL 18 copy of the JET-89 baseline. The original local import remains reproducible at its original cutoff. Bubble development now includes a third flight. Keep the preflight and postflight snapshots separate when comparing maintenance data.

In Ardia, an Account administrator scheduled a one-way KOPF → KMIA flight for TEST-LB-28Q with a synthetic pilot and no passengers. Web used the Scheduling RPC and an assigned AT45 pilot. In both apps the pilot saved a draft, reloaded the list, continued the unnumbered entry, closed it and reopened FLT-00043. The UTC readings were 19:10 OUT, 19:12 OFF, 19:26 ON and 19:30 IN. The leg recorded 14 NM, one daytime landing, 3000 lb off and 2800 lb on. Web required explicit takeoff counts. The test used one daytime takeoff.

| Flight | Block time | Flight time | Result |
| --- | --- | --- | --- |
| FLT-00041 | 00:34 · 0.57 h | 00:20 · 0.33 h | Unchanged import |
| FLT-00042 | 00:16 · 0.27 h | 00:12 · 0.20 h | Unchanged import |
| FLT-00043 | 00:20 · 0.33 h | 00:14 · 0.23 h | Filled v1, one pilot credit in Web |

Both databases recorded 101:01 and 73 landings, engines 90:56 / 64 cycles and 81:06 / 55 cycles, APU 30:42 / 41 cycles and 2800 lb. Bubble's aircraft form showed 90:05 for engine 1. App Data stored 56 minutes. As in JET-88, use the active HH:MM fields for this aircraft and calculate decimal durations from the clocks. The inactive decimal counters are not additional hours.

Bubble advanced the flight counter to 44 and retained 83 as the last issued maintenance number. Web stores the next numbers, FLT-00044 and MNT-00084. No maintenance entry was issued. The Web draft created no credit or number. Reusing its revision after closure failed. Both imported records and their snapshots matched the baseline byte for byte.

### Access checks

- Bubble development showed the two historical flights to their owner. A different owner in the same account had a filtered list after reload but could still open the direct FLT-00042 link. An Account pilot assigned to other registrations could also see the test flights. These observations describe the tested sessions only.
- Web used local test mode with a temporary second owner identity in the isolated copy. The assigned pilot and matching owner saw the history and opened the same private PDF URL (HTTP 200). The second owner could open the list route but saw no matching flights and received HTTP 404 for that URL. Neither owner could edit the closed Account pilot flight. The pilot could request a correction only on the new flight. The imported flights remained read-only.
- Direct RPC checks denied all six mutations on all three flights for both the other owner and a different account. Revoking the pilot assignment removed list and document access in the rollback test. No hosted data was changed.

Run `psql -X -v ON_ERROR_STOP=1 -f supabase/tests/imported_flights.sql` against a migrated test database with the airport catalog. The transaction creates its own users, aircraft, historical flight and next leg and rolls back. Run `node --experimental-strip-types --test tests/aircraft-logbooks.test.mjs` for the duration comparisons.
