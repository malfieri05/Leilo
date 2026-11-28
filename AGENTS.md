<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project agent skills

The **unslop** skill lives at `.agents/skills/unslop/` (installed from [cursor/plugins](https://github.com/cursor/plugins)). It strips common AI writing patterns from copy, docs, and UI strings.

- **Refresh after clone:** `npx skills experimental_install` (uses `skills-lock.json`).
- **Reinstall or update:** `npx skills add https://github.com/cursor/plugins --skill unslop`
- **Use in chat:** ask the agent to follow the **unslop** skill when editing or reviewing prose (it is not auto-invoked).

## ARK UI

When adding **toggles** or **segmented controls** anywhere in this app, use the shared `SlideToggle` component (`src/components/slide-toggle.tsx`)—see `docs/ark-ui.md`. Do not introduce one-off toggle styles.

When adding **Leaflet map views**, call `addMapViewResetControl` (see `docs/ark-ui.md`) so reset sits under the +/- zoom control.
