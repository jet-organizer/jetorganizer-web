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

## Interface and language

- Always use HeroUI v3 (`@heroui/react`) components for the interface. Consult the v3 documentation before implementing them.
- Keep form fields shadow-free, including search inputs and select triggers. Preserve visible keyboard focus indicators.
- Use English for all app copy, accessibility labels, page titles, and route names. Use U.S. English for locale-sensitive display.
- Use English for source code identifiers, file and directory names, comments, and repository documentation.

### HeroUI field patterns

- **ColorPicker.** Follow `SchedulingColorField` in [new-aircraft-fields.tsx](features/aircraft/views/new-aircraft-fields.tsx). Compose the trigger with a swatch and hex preview. Put `ColorArea`, the hue `ColorSlider`, and an editable hex `ColorField` in the popover. Submit the controlled color as a hex string.
- **DatePicker.** Follow `MaintenanceDueDateField` in [new-aircraft-fields.tsx](features/aircraft/views/new-aircraft-fields.tsx). Compose the segmented `DateField` with the calendar trigger and popover, including month navigation and the year picker. Set the locale to `en-US` with `I18nProvider` and submit through the picker’s `name` prop.
- **SearchField.** Follow `AircraftTypeSearch` in [aircraft-type-search.tsx](features/aircraft/views/aircraft-type-search.tsx). Use the secondary variant with a label, search icon, input, and clear button. For catalog suggestions, use a HeroUI `ListBox`, support keyboard selection, and clear stale validation when the value matches the catalog. For server-backed lookups with a stored ID, see the debounced `ComboBox` in [home-base-search.tsx](features/aircraft/views/home-base-search.tsx).
