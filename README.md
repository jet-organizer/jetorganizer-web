This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

This project uses [`next/font`](https://nextjs.org/docs/app/getting-started/fonts) to load Inter and Geist Mono. The HeroUI theme is defined in `app/globals.css`. Light is the default, and setting `data-theme="dark"` on the root element applies the dark palette.

## Modal forms and selection controls

Use `modal-form` on a HeroUI `Form` between `Modal.Header` and `Modal.Body`. Place `Modal.Footer` inside the form. The body scrolls while actions remain accessible. Use `space-y-4` for stacked sections in a block body or `gap-4` inside a grid. Keep identifying details in the header and reserve helper text for constraints and consequences.

Use the [HeroUI v3 Checkbox](https://heroui.com/en/docs/react/components/checkbox.mdx) with `variant="secondary"` on forms and modal surfaces. Place `Checkbox.Control` with its default `Checkbox.Indicator` and the clickable label inside `Checkbox.Content`. Use Tailwind classes on the parts for layout. Keep the native shape, colors and interaction states.

## Dashboard access

[Local test mode](docs/local-test-mode.md) lets a designated JetOrg superadmin switch between synthetic roles and try Aircraft Logbooks with persistent, isolated data on localhost.

`/` redirects to `/auth`. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env.local` using [`.env.example`](.env.example) as a reference. Users sign in with their email and password and land on `/app`. Select the logo at the top of the sidebar to open **Settings** or **Log out**. Sign-out also remains available in Settings.

Provision the initial JetOrg superadmin with a confirmed Auth identity, matching active profile and role. Use **Accounts → Users → Invite user** for subsequent identities. Enable the email provider and turn off **Allow new users to sign up** in the hosted project's Auth settings to match the local configuration. Account identities live in `auth.users`. Existing Clerk or Bubble users need Supabase accounts before they can sign in. Legacy aircraft without account membership remain private. Before cutover, reconcile their account and aircraft owner with the source records.

In development, if the Supabase credentials are missing, `/auth` offers a link to preview the dashboard. In production, the dashboard requires a Supabase Auth session. The HeroUI demo is available at `/demo`.

## User invitations

Apply the Users migration before starting the updated app. Set the server-only `SUPABASE_SECRET_KEY` in the hosting environment and set `APP_URL` to the trusted origin of this Next.js site. Never use a public variable for the secret. Add the exact `/auth/invite` URL for each environment to Supabase Authentication → URL Configuration and configure custom SMTP for recipients outside the Supabase project team. Keep the invite email template linked to `{{ .ConfirmationURL }}`. Local development uses `http://localhost:3000/auth/invite`.

The server reserves an email for five minutes after verifying the actor. Supabase Auth consumes a single-use ticket when inserting the identity. The trigger rechecks permissions and creates the profile and roles in that transaction. Existing emails are rejected. The recipient follows the invitation link and sets a password. No temporary password is emailed. Use a controlled mailbox when testing actual delivery.

The directory uses authenticated RPCs. JetOrg can see all organizations, Account is limited to its account, and Aircraft Owner is limited to its owner. Pilot and Dispatcher block directory access for both non-JetOrg types, including combinations with administrative roles. Admin can invite and edit non-superadmins. Only Superadmin can manage superadmins or delete users. Email and membership are immutable in the editor. Self-deletion and removal of the last active superadmin in each scope are blocked.

Run `node --test tests/*.test.mjs` for application tests and run `supabase/tests/users.sql` on an isolated migrated database for authorization, invitation and persistence checks. The SQL test rolls back all fixtures.

### Users and browser history

Back and Forward reload Users with the current session before displaying the directory. The server checks the sidebar, visible contacts and available actions again. Search, pagination and unsaved dialogs reset on this reload.

To verify [JET-94](https://linear.app/jetorg/issue/JET-94), use independent Account and Aircraft Owner sessions with Mock mode off. Open Users, go Home, then change the user's scope in the test environment. Returning should show only the current contacts. Assigning Pilot or Dispatcher must hide Users and produce the same not-found page as a fresh direct visit. A failed directory request must never restore previous rows or controls.

## Scheduling and browser history

Back and Forward reload Scheduling with the current server permissions before displaying calendar data. The selected date, view and optional owner and aircraft IDs travel in the URL. The calendar applies filters only to the current fleet. Aircraft Owner can filter by aircraft and sees a read-only maintenance summary. Open dialogs and unsaved changes are discarded when the calendar reloads.

To verify [JET-93](https://linear.app/jetorg/issue/JET-93), open a populated week as an Account user with Pilot and Dispatcher, set both filters and go Home. Back should restore the same authorized week. Repeat as an Aircraft Owner using Forward from Home. Change the account or owner in a separate test session and verify that previous events disappear. Remove Pilot while retaining Dispatcher and verify that history and a direct visit both show the not-found page. A failed calendar read must never show cached events.

## Pilot type ratings and aircraft

With mock mode off, open **Users → Invite user** or **Users → Actions → Edit**. Select **Pilot** and add at least one **Aircraft type rating** for an Account or Aircraft Owner pilot. The picker suggests types from the fleet and searches the full catalog. A rating can be saved without assigning any aircraft.

Choose matching registrations under **Pilot aircraft**. Directory administrators can assign an Account pilot across the account's fleet. An Aircraft Owner pilot can only be assigned to that owner's aircraft. Removing a rating previews the registrations that will be unassigned on save. Adding it back before saving restores the draft selection. Removing the Pilot role clears both ratings and assignments.

Scheduling requires both the type rating and the specific registration for new pilot selections. An owner can select an assigned Account pilot without gaining directory access to that profile. Saved flights retain their crew after revocation. On databases with existing assignments, enter verified ratings before scheduling those pilots. The migration does not infer qualifications from registrations. Default aircraft and landing currency remain separate.

Run `supabase/tests/pilot_aircraft.sql` and `supabase/tests/scheduling.sql` on an isolated migrated database. Both tests roll back their fixtures.

## Aircraft Logbooks and pilot activity

Open **Flight Ops → Logbooks → Aircraft**. Each scheduled leg on a logbook-enabled aircraft starts as Pending. Save a draft without a pilot or review and close with a currently eligible pilot flying and at least one landing. A closure assigns a number, posts aircraft counters and credits the pilot. To correct a closed entry, choose **View → Correct logbook**, explain the change and submit it for review. Only an authorized Admin or Superadmin can approve, reject or void. Closed entries keep their numbers and version history.

See [JET-11 · Aircraft logbooks](docs/aircraft-logbooks.md) for permissions, posting rules, migration behavior and test coverage.

A manual Account total and completed logbooks cannot coexist for the same account, pilot, aircraft type and UTC day. Review the manual total before replacing it with all corresponding legs. External activity remains additive. Multiple completed legs on one day count independently. A completed row retains the original plan and crew even after a calendar change or deletion. The link uses trip ID, airport pair and occurrence within the trip. Review repeated routes after reordering or removing identical legs.

Run `supabase/tests/aircraft_logbooks.sql` with the airport catalog on an isolated migrated database. It rolls back all fixtures.

## Pilot activity and landing currency

With mock mode off, use **Users → Actions → Pilot activity**. Admins can manage pilots in their directory scope except Superadmins. Superadmins can manage all pilots in scope. Record the day's completed takeoffs and landings by aircraft type, UTC date and source (Account or External). Edit the existing totals to add activity for the same date, type and source. Scheduled trips never contribute activity. Deleting a profile also deletes its history.

In **Scheduling → Crew members**, choose a distinct pilot for each occupied PIC or SIC position. Positions apply to the whole trip. Additional crew have no implied position. Flight details and the editor check each leg separately using its scheduled UTC date. A leg on December 28 with a two-day lookback includes December 26 and 27. Only completed activity for that pilot, account and aircraft type counts, across registrations, manual totals and completed logbook legs.

Combined mode adds day and night landings. Split mode evaluates each configured takeoff and landing minimum. Blank fields are omitted. If all applicable fields are blank, the result is unavailable. An explicit zero requires no activity for that metric. Passenger legs show a warning for the PIC and for an assigned SIC when the account requires it. Other results are informational. Warnings allow saving. These account checks do not certify regulatory compliance.

Run `supabase/tests/landing_currency.sql` on an isolated migrated database to verify access, daily totals, time boundaries, aircraft types, seat assignments and saved trips. It rolls back its fixtures.

## Crew documents

Apply the crew records migration after Users. Open **Flight Ops → Documents** or **Users → Actions → Crew documents** after creating a profile. The profile's assigned roles determine the available categories. Removing a role hides unsupported records until an eligible role is restored. Deleting a profile permanently removes its records and attachments.

Directory readers can view and download records in their existing scope. Admins can manage records for non-superadmins and Superadmins can manage all in-scope records. The page, server actions and authenticated database functions check access. Previews and downloads use the same session-checked endpoint. The browser displays images and renders PDF pages locally without sending files to an external viewer. JPG, PNG and PDF files are limited to 150 KB each. The form accepts up to 900 KB per save to stay under the server action body limit. Edit the record to attach more.

Expiration warnings appear in the list from 30 days before expiration through the expiration date. Licenses may have no expiration. The module does not send reminder emails. Run `supabase/tests/crew_records.sql` in an isolated migrated database to check authorization, attachment handling, stale updates and deletion. All fixtures roll back.

## Aircraft

Apply the manage_aircraft migration after Users. Turn off **Mock mode** in Settings to manage real records under **Flight Ops → Aircrafts**. Each active Account user with access can add, edit and delete aircraft within their account. Dispatcher blocks access unless Pilot is also assigned. JetOrg and Aircraft Owner have no access to this directory. The linked owner must be active and belong to the same account.

The database derives membership from the authenticated session. Registrations are unique per account. Initial counters use seconds regardless of display format. Registration, type, initial counters, fuel unit, initial unit price and logbook setup are locked on edit. A revision check protects edits and deletions against stale forms.

Run `node --test tests/aircraft.test.mjs` for field mappings and validation. Run `supabase/tests/aircraft.sql` against a migrated test database for account isolation, role combinations and protected columns. The SQL transaction rolls back its fixtures.

## Supabase database

The server client in `shared/supabase/server.ts` uses the signed-in user's Supabase session for database queries. Next.js Proxy refreshes session cookies for auth and dashboard requests. [Supabase SSR guide](https://supabase.com/docs/guides/auth/server-side/creating-a-client)

After authenticating the CLI, run `supabase link --project-ref <ref>` to link the project and `supabase migration new <name>` to create each migration in `supabase/migrations/`. Track migrations in version control with the code. Enable RLS on exposed tables and explicitly grant access to the roles that need it. [Database migrations guide](https://supabase.com/docs/guides/local-development/database-migrations)

## MVVM architecture

`app/` contains the Next.js routes and special files. Each route composes its feature's view and can load its initial data on the server. Feature code lives in `features/`.

```text
app/
  page.tsx                          # Redirect to /auth
  layout.tsx                        # Root layout
features/
  home/
    views/
      home-view.tsx                 # Demo page view
      hero-ui-demo.tsx              # Interactive HeroUI component
```

Each feature uses the layers it needs.

| Folder | Responsibility |
| --- | --- |
| `views/` | Render the interface and connect component events to the view model. |
| `view-models/` | Prepare data for the view and manage its state and actions. Use a React hook for interactive state, such as `use-aircraft-list-view-model.ts`. |
| `models/` | Define the feature's entities, business rules, and data operations. Modules that require credentials or access to private data run on the server. |

The aircraft route loads the fleet on the server. The shared record table handles filtering, sorting and pagination. Aircraft business rules live in `features/aircraft/models/`.

The demo in `home` uses the HeroUI dialog's built-in open state, so it only needs `views/`.

## Issue tracking

Use [JetOrganizer Web in Linear](https://linear.app/jetorg/project/jetorganizer-web-287134d063e7) to plan and track work. Check the [JET issue list](https://linear.app/jetorg/team/JET/all) for existing work before creating an issue. Select **JetOrganizer Web** as the project for new web issues.

For example, for issue `JET-123`, run `git flow feature start JET-123-aircraft-search` and title the pull request `[JET-123] Add aircraft search`. Include the issue URL in the description and paste the pull request URL into the Linear issue so both are easy to find.

## Git Flow

`main` holds production releases, and `develop` brings together changes for the next release.

After cloning the repository, run `git flow init` with Git Flow installed. Choose `main` for production, `develop` for integration, and the prefixes below. Repeat this setup for each clone because Git stores it in `.git/config`.

| Branch | Starts from | Purpose |
| --- | --- | --- |
| `feature/` | `develop` | Build changes for integration into `develop`. |
| `release/` | `develop` | Prepare a release for `main` and incorporate its updates into `develop`. |
| `hotfix/` | `main` | Fix a production issue and bring the fix into `develop`. |
| `support/` | `main` or a release tag | Maintain a previous release. |

When a feature branch is requested, use `git flow feature start <name>`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
