# Local test mode

Use this environment to exercise the migrated database workflows with synthetic records. Sign in to [localhost](http://localhost:3000/app/logbooks/aircraft) with the designated JetOrg superadmin. Confirm that **Local test mode** is visible before making changes.

## Testing Aircraft Logbooks

Open **Flight Ops → Logbooks → Aircraft**. The initial Jet Labs account has one AT45, `TEST-LB-01`, owned by Miami Aviation. Both legs of KMIA → KFLL → KOPF start as Pending on the UTC date when the database is first created. Use **Scheduling** to add more flights.

The profile selector uses a session cookie shared across tabs. Save work before switching and refresh any other open tabs. Switching returns to Aircraft Logbooks or, for JetOrg, Home.

| Profile | Initial access |
| --- | --- |
| Account superadmin (default) | Fill, review corrections and void entries in Jet Labs. |
| Pilot · Alex Morgan | Fill assigned legs and request corrections. Cannot approve or void. |
| Aircraft owner | Miami Aviation aircraft only. The owner superadmin can select the eligible owner pilot, Sam Rivera. |
| JetOrg superadmin | Synthetic JetOrg identity. No Aircraft Logbooks access. |

Check that a pilot can save a draft, close it with the required landing and pilot, then request a correction. Switch to the account superadmin to review it. Reload and compare history, aircraft counters and pilot activity. See [Aircraft Logbooks](aircraft-logbooks.md) for the detailed rules.

## Setup and lifecycle

1. Configure the normal Supabase sign-in variables in `.env.local`. Set the server-only `JET_TEST_USER_ID` to the designated user's Supabase Auth UUID. Keep it out of version control.
2. Use a recent Node.js with `process.loadEnvFile` (tested on Node 24), curl and PostgreSQL 18 with the extensions required by the migrations. The default binary directory is `/Library/PostgreSQL/18/bin`. Set `JET_PG_BIN` for another installation.
3. Install the [PostgREST v16.8 binary](https://github.com/PostgREST/postgrest/releases/tag/v16.8) for your platform as `~/.local/share/jetorganizer-web/postgrest`. Make the directory private (0700) and the binary executable. Unix sockets are required.
4. Run `npm run dev`. The predev script starts the private cluster, applies outstanding project migrations by filename and imports airports and fixtures on first use. Running it again preserves edits. The local services remain running after Next.js stops.
5. To disable the mode, stop Next.js, run `npm run test-db:stop`, clear `JET_TEST_USER_ID` and restart Next.js. Close old test tabs first. This preserves the local database. With the variable cleared the app uses the configured hosted database.

## Isolation and limits

The hosted service verifies the signed-in user and their current JetOrg superadmin role on each test request. Development mode, the configured UUID and a loopback host with consistent origin and forwarding headers are required. Only the four predefined local profiles can be selected. Production ignores the setting.

Next.js sends database calls over a private Unix socket to PostgREST, which runs the project's RPCs and row-level policies as `authenticated`. The local Auth shim maps a server-selected synthetic identity to `auth.uid()`. Only the local OS user should have access to these sockets. Use synthetic records only. Never apply the bootstrap or seed SQL to a hosted project. No hosted database fallback is used for test operations.

Sign-in and sign-out use real Supabase Auth. Email invitations, account branding and Storage uploads are unavailable in this mode. Existing interface previews remain previews. This environment does not verify hosted email delivery, hosted Storage, real tenant memberships or Bubble parity.

## Verification

- Ardia on localhost showed both pending legs, opened Fill logbook as the assigned pilot, hid Maintenance for the owner and hid Logbooks for JetOrg. Restored Account superadmin and reloaded.
- On a separate disposable cluster, the application database client saved a draft, closed it, requested a correction, denied pilot approval, approved as the account superadmin and voided the entry. All five history entries survived a database restart.
- The Aircraft Logbooks, Scheduling, Landing Currency and Pilot Aircraft SQL suites passed against that cluster. Run `node --experimental-strip-types --test tests/*.test.mjs` for the application checks.
