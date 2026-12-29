# Local test mode

Use this environment to exercise the migrated database workflows with synthetic records. Sign in to [localhost](http://localhost:3000/app/logbooks/aircraft) with the designated JetOrg superadmin. Confirm that **Local test mode** is visible before making changes.

## Testing Aircraft Logbooks

Open **Flight Ops → Logbooks → Aircraft**. The initial Jet Labs account has one AT45, `TEST-LB-01`, owned by Miami Aviation. Both legs of KMIA → KFLL → KOPF start as Pending on the UTC date when the database is first created. Use **Scheduling** to add more flights.

The profile selector uses a session cookie shared across tabs. Save work before switching and refresh any other open tabs. Switching opens Maintenance Logbooks for Technician and both inspectors, Home for JetOrg and Aircraft Logbooks for other profiles.

| Profile | Initial access |
| --- | --- |
| Account superadmin (default) | Fill, review corrections and void entries in Jet Labs. |
| Pilot · Alex Morgan | Fill assigned legs and request corrections. Cannot approve or void. |
| Technician · Casey Lane | Sign eligible single-signature work on TEST-LB-01 with a fictional A&P license. |
| Inspector · Jordan Reed | Technician on TEST-LB-01 with a fictional A&P license. A Superadmin must enable inspection authority. |
| Inspector · Taylor Brooks | Second synthetic Technician for reassignment tests. Requires separate inspection authority. |
| Aircraft owner | Miami Aviation aircraft only. The owner superadmin can select the eligible owner pilot, Sam Rivera. |
| JetOrg superadmin | Synthetic JetOrg identity. No Aircraft Logbooks access. |

Check that a pilot can save a draft, close it with the required landing and pilot, then request a correction. Switch to the account superadmin to review it. Reload and compare history, aircraft counters and pilot activity. See [Aircraft Logbooks](aircraft-logbooks.md) for the detailed rules.

## Testing Maintenance Logbooks

Choose **Technician · Casey Lane** in Local test mode. Open **Add new entry** for TEST-LB-01 and enter a synthetic discrepancy. Open **Signoff**, select **Watch item (MWI)**, add a test note, confirm the single-signature condition and draw a test mark. Reopen the entry and select **Resolve watch item** with a different mark. After reload both actions should appear under **Signed actions** with the same folio. Use another test report for a direct corrective closure.

The local starter installs this profile, assignment and test policy once on new and existing local clusters. Subsequent starts preserve assignment, license and policy changes. If the original training aircraft was removed or renamed, assign an available training aircraft in Users. Never use real signatures or credentials in test records.

### Testing Parts Record

As Casey Lane, open a new test discrepancy and choose **Signoff → Corrective action → Add part**. Check that an incomplete row cannot submit. Enter OFF and ON numbers with leading zeros, a fictional tool and its due date. Add a private test file, add another row and remove that row. Verify that changing the first row clears a previous test signature and confirmation. Sign again and reload. Check **Signed actions**, file preview and **Print Logbook**. The earlier report revision must have no parts.

Repeat under an inspection policy. Return the request, check that the values are available to revise, reattach evidence and resubmit. Reassign and approve. Check that only the approved values print and that a text correction preserves the files and part values. See `supabase/tests/maintenance_signoff.sql` and `supabase/tests/maintenance_resolve_dmi.sql`.

### Testing FC Deferral

Select **Pilot · Alex Morgan**, open **Logbooks → Maintenance** and create an entry on TEST-LB-01. Choose **FC Deferral**, enter a test MEL reference, transfer number and reason, then select an advisor. The starter supplies a fictional ATP credential once. Confirm that the simulated case permits a single signature and draw a new test mark. Reload and check **Closed/DMI** and **View → Signed actions**. Use an entry with an existing watch to check that the MWI is preserved. See the [test intervals and limitations](maintenance-logbooks.md#fc-deferral-and-dmi-in-local-test-mode).

### Testing Resolve DMI

Switch to **Technician · Casey Lane** and open **Resolve DMI** on the deferred test entry. Check the pilot, MEL reference, transfer number and due date. Enter the simulated repair, confirm eligibility for a single signature and sign with a fresh test mark. Reload and verify that **Closed** stays constant and **DMI** decreases by one. Reopen **Signed actions** to check the original deadline and both actions.

For inspection, use a second deferred test entry and the **Corrective action** policy below. The entry stays Closed with its DMI active through inspection, reassignment or return. Only approval clears the DMI. An independent MWI stays active.

### Testing Airworthiness release

The starter grants the synthetic Casey Lane profile release authority once for its TEST-LB-01 assignment. Revoking that assignment also removes release authority. Never provision the training grant on a hosted account.

As Casey, sign a simulated corrective action. Leave **Airworthiness release** at **No** to verify closure alone. On a second test entry choose **Yes**, enter a simulated inspection type and select **Sign and continue**. Verify that the work was saved and the new signature pad is empty. Cancel, reopen **View → Airworthiness release** and enter the inspection type again. Check the editable station and release date, select a test credential and use a new test mark. Reload after **Sign and release**. Look for both **Closed** and **Released**, the original corrective work and the separate release in **Signed actions**. Confirm that the Closed total did not change during release.

### Testing a second signature

As Account superadmin, edit Jordan Reed in Users. Enable Authorized inspector for TEST-LB-01, then enable A&P for the desired action in Settings under Inspector licenses. Set that action to Always. As Casey Lane, submit a synthetic entry and request inspection from Jordan. Confirm that the entry stays Open. Switch to Jordan Reed to return it with a reason or sign and approve. After a return, Casey can revise the work and sign again. Verify both timestamps after reload. The local starter installs both inspector profiles once and preserves later permission changes.

To test reassignment, authorize Taylor Brooks for the same aircraft. Request another inspection from Jordan. As Account superadmin, open **Reassign inspector** in the row menu, choose Taylor and enter a reason. Reload and verify the history. Jordan should lose the review action. As Taylor, approve the test work and check that the original technician signature is unchanged. Restore the test permissions afterward.

### Testing Print Logbook

Use synthetic records only. Test both **Actions → Print Logbook** and **Actions → View → Print Logbook**. Check the aircraft, folio, station, ATA and report. Select an earlier revision, zoom and open **Print**. Cancel the system dialog. Use **Download PDF** and compare the file with the preview. Every local page must show **TEST ONLY** and an older revision must also show **HISTORICAL COPY**.

For a resolved DMI, compare the deferral revision and its MEL and expiration date with the resolution. For a release, check that the preceding revision shows **Not issued** and that the released copy has a separate signature. For dual inspection, check both names and signature images. The December 29 Ardia run used TEST-LB-01 folios MNT-00083 and MNT-00084. Local folios depend on prior test activity.

Run `supabase/tests/maintenance_print.sql` for original and amended reports, correction decisions, voids and revoked access. Run `node --test tests/maintenance-print.test.mjs` to check US Letter dimensions, long notes, page identity and signature details.

### Testing maintenance tracking

Open **Print Logbook** on a synthetic TEST-LB-01 entry as Account superadmin or its assigned Technician. Choose **Send to maintenance tracking** and check the recipient, optional CC, subject and filename. Cancel and confirm there is no new history. Choose **Simulate send**, reload and reopen. Check the UTC time, actor, recipients, revision and **Saved locally** outcome. **Simulate resend** records a separate attempt. Check that the Pilot profile and historical copies have no send button.

Test mode writes the SendGrid request body and base64 PDF to `~/.local/share/jetorganizer-web/tracking-outbox/<request-id>.json` with owner-only permissions. No network mail request is made. Keep these files out of Git and use synthetic data. The December 29 Ardia run verified both simulated attachments for MNT-00084 against the downloaded revision 3 byte for byte.

Run `node --test tests/maintenance-tracking.test.mjs` for the message and simulated provider responses. Run `supabase/tests/maintenance_tracking.sql` on an isolated database with and without the local marker to verify role restrictions, retries, audit history, stale confirmations and unchanged logbook data.

### Testing Send for repair

Use a synthetic Open discrepancy or an outstanding DMI. From the row menu, select **Send for repair**, choose **Test Airframe Services**, enter an address under `example.invalid` and choose **Review email**. Cancel and check that no attempt was added. Repeat and select **Simulate send**. Reload to check **Repair simulated** and the history. The operational status must stay unchanged.

Open the latest JSON message in the private `~/.local/share/jetorganizer-web/repair-outbox/` directory. Treat the link and code as sensitive. Never commit the message. The test link works only on the local development host and the recipient lookup sends no test profile identity. Verify a wrong code, the correct code, reload and a confirmed resend. The previous link should fail even with the original code. The December 29 Ardia test used TEST-LB-01 / MNT-00085. Folios depend on previous local activity.

Run `node --test tests/maintenance-repair.test.mjs` and `supabase/tests/maintenance_repair.sql`. The SQL suite covers both grant configurations, status transitions, scope, expiry, lockout, immutable history, stale requests, retry and replacement. Live delivery requires a separate controlled inbox test.

## Setup and lifecycle

1. Configure the normal Supabase sign-in variables in `.env.local`. Set the server-only `JET_TEST_USER_ID` to the designated user's Supabase Auth UUID. Keep it out of version control.
2. Use a recent Node.js with `process.loadEnvFile` (tested on Node 24), curl and PostgreSQL 18 with the extensions required by the migrations. The default binary directory is `/Library/PostgreSQL/18/bin`. Set `JET_PG_BIN` for another installation.
3. Install the [PostgREST v16.8 binary](https://github.com/PostgREST/postgrest/releases/tag/v16.8) for your platform as `~/.local/share/jetorganizer-web/postgrest`. Make the directory private (0700) and the binary executable. Unix sockets are required.
4. Run `npm run dev`. The predev script starts the private cluster, applies outstanding project migrations by filename and imports airports and fixtures on first use. Running it again preserves edits. The local services remain running after Next.js stops.
5. To disable the mode, stop Next.js, run `npm run test-db:stop`, clear `JET_TEST_USER_ID` and restart Next.js. Close old test tabs first. This preserves the local database. With the variable cleared the app uses the configured hosted database.

## Isolation and limits

The hosted service verifies the signed-in user and their current JetOrg superadmin role on each test request. Development mode, the configured UUID and a loopback host with consistent origin and forwarding headers are required. Only the seven predefined local profiles can be selected. Production ignores the setting.

Next.js sends database calls over a private Unix socket to PostgREST, which runs the project's RPCs and row-level policies as `authenticated`. The local Auth shim maps a server-selected synthetic identity to `auth.uid()`. Only the local OS user should have access to these sockets. Use synthetic records only. Never apply the bootstrap or seed SQL to a hosted project. No hosted database fallback is used for test operations.

Sign-in and sign-out use real Supabase Auth. Email invitations, account branding and Storage uploads are unavailable in this mode. Existing interface previews remain previews. This environment does not verify hosted email delivery, hosted Storage, real tenant memberships or Bubble parity.

## Verification

- Ardia on localhost showed both pending legs, opened Fill logbook as the assigned pilot, hid Maintenance for the owner and hid Logbooks for JetOrg. Restored Account superadmin and reloaded.
- On a separate disposable cluster, the application database client saved a draft, closed it, requested a correction, denied pilot approval, approved as the account superadmin and voided the entry. All five history entries survived a database restart.
- The Aircraft Logbooks, Scheduling, Landing Currency and Pilot Aircraft SQL suites passed against that cluster. Run `node --experimental-strip-types --test tests/*.test.mjs` for the application checks.
