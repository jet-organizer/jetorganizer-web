<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## JetOrganizer context

- JetOrganizer is a web app for managing private aircraft, primarily in the United States.
- The current version runs on Bubble.io and stores its data in Bubble.
- The project migrates the app from Bubble to Next.js and uses Supabase for the new database.
- The app uses Supabase Auth for user authentication.
- JetOrganizer is moving toward an agentic experience. Home is the entry point to the assistant for managing operations.

## Bubble migration principles

- Use Bubble as a functional reference. Identify the business rules and expected outcomes of each workflow, then verify them in the new app with representative scenarios and edge cases.
- For each CRUD module, use Ardia to exercise the full workflow in Bubble's test version and repeat it in the new app with equivalent test data and permissions. Create a uniquely named test record, find and reopen it after reloading, edit it, verify the saved fields and list, then test deletion and confirm the result after reloading. Use only records created for the test.
- Compare validation, defaults, relationships, permissions and persisted results. Document intentional improvements, discrepancies and untested steps. A mock-only run cannot verify database persistence.
- Apply improvements directly when they preserve expected behavior. Simplify the architecture, remove duplicate logic and unnecessary steps, and make workflows easier to use and maintain.
- Centralize permission rules and enforce them on the server. Use the assistant to automate repetitive tasks when it saves users work while preserving access controls and required confirmations.
- If a proposed improvement would change a business rule or expected behavior, explain the impact and ask the user before implementing it.

## User types, roles, and sidebar permissions

- JetOrg, Account, and Aircraft Owner are user types. Users of the same type may have different assigned roles and see different sidebar entries.
- Treat the Bubble sidebar inventories in [JET-5](https://linear.app/jetorg/issue/JET-5), [JET-16](https://linear.app/jetorg/issue/JET-16), and [JET-19](https://linear.app/jetorg/issue/JET-19) as provisional observations from individual sessions. Avoid hardcoding a menu by user type alone.
- As each module is migrated, verify sidebar visibility, direct route access, allowed actions, and data scope separately for each relevant combination of user type and assigned roles. Enforce access on the server and in Supabase independently of menu visibility.
- Track confirmed rules and unresolved combinations in [JET-6](https://linear.app/jetorg/issue/JET-6). Update the affected module issues as the rules evolve.

## Linear

- Track this repository in [JetOrganizer Web](https://linear.app/jetorg/project/jetorganizer-web-287134d063e7) under the [JetOrganizer team (JET)](https://linear.app/jetorg/team/JET/all).
- Use the project MCP server `linear_jetorganizer` for this repository. The global `linear` server belongs to Rial. Never file JetOrganizer work in Rial.
- Before writing to Linear, verify the workspace is `jetorg` and the team is `JET`. If the project server is unavailable, use the JetOrganizer workspace in the Linear app.
- Before creating each JetOrganizer issue or sub-issue, always read the latest version of [the JetOrganizer Web issue guide](https://linear.app/jetorg/document/como-organizamos-los-issues-de-jetorganizer-web-en-linear-00224dd945f8) in Linear and follow its rules.
- When working on a Linear issue, include its `JET-<number>` identifier in the Git Flow branch name and pull request title. Link the issue in the pull request description.

## Git Flow and branch cleanup

Use `develop` for integration and reserve `main` for production releases. Follow the [Git Flow conventions](README.md#git-flow) for releases and hotfixes.

1. **Start from an up-to-date `develop`.** Run `git fetch --prune origin`, inspect the working tree and compare local and remote branches. Switch to `develop` and fast-forward with `git merge --ff-only origin/develop`. Investigate any local-only commits or divergence before starting a feature. Preserve unrelated work.
2. **Create the feature branch.** Run `git flow feature start JET-<number>-<short-description>`. Implement, test and document the change. Review the diff and commit only the relevant files. Keep credentials and generated test artifacts out of Git.
3. **Open a pull request into `develop`.** Push the feature branch, verify the base and head, and describe the changes, test results and pending migrations. Link the Linear issue in the PR and add the PR URL to the issue.
4. **Verify and merge.** Check the Vercel preview and required GitHub checks and reviews for the latest commit. Resolve failures or conflicts before merging the PR into `develop`. Use a merge commit to preserve feature history.
5. **Clean up after integration.** Fetch again, switch to `develop` and fast-forward to `origin/develop`. Confirm the PR is merged and verify that each local and remote feature tip is an ancestor of `origin/develop` with `git merge-base --is-ancestor <ref> origin/develop`. Delete only verified merged branches, using `git branch -d` locally and checking that the remote tip has not changed before deleting it. Keep branches with unmerged work, open PRs or active worktrees. Never force-delete a branch to bypass a failed check.
6. **Finish on `develop`.** Prune stale remote references, verify that local and remote `develop` match and check the Vercel deployment for the merge commit. Report the PR, merge commit, branches removed and any outstanding release steps.

## Interface and language

- Before designing a new JetOrganizer screen or changing the design of an existing one, always read the latest version of [the JetOrganizer Web design specification](https://linear.app/jetorg/document/especificacion-de-diseno-de-jetorganizer-web-c1e1369e91db) in Linear and follow its guidelines.
- Always use HeroUI v3 (`@heroui/react`) components for the interface. Consult the v3 documentation before implementing them.
- Avoid colored left borders and decorative side stripes on cards. Use a uniform border, background tint, or icon to communicate status.
- Keep form fields shadow-free, including search inputs and select triggers. Preserve visible keyboard focus indicators.
- Use English for all app copy, accessibility labels, page titles, and route names. Use U.S. English for locale-sensitive display.
- Use English for source code identifiers, file and directory names, comments, and repository documentation.

### HeroUI field patterns

- **ColorPicker.** Follow `SchedulingColorField` in [new-aircraft-fields.tsx](features/aircraft/views/new-aircraft-fields.tsx). Compose the trigger with a swatch and hex preview. Put `ColorArea`, the hue `ColorSlider`, and an editable hex `ColorField` in the popover. Submit the controlled color as a hex string.
- **DatePicker.** Follow `MaintenanceDueDateField` in [new-aircraft-fields.tsx](features/aircraft/views/new-aircraft-fields.tsx). Compose the segmented `DateField` with the calendar trigger and popover, including month navigation and the year picker. Set the locale to `en-US` with `I18nProvider` and submit through the picker’s `name` prop.
- **SearchField.** Follow `AircraftTypeSearch` in [aircraft-type-search.tsx](features/aircraft/views/aircraft-type-search.tsx). Use the secondary variant with a label, search icon, input, and clear button. For catalog suggestions, use a HeroUI `ListBox`, support keyboard selection, and clear stale validation when the value matches the catalog. For server-backed lookups with a stored ID, see the debounced `ComboBox` in [home-base-search.tsx](features/aircraft/views/home-base-search.tsx).
