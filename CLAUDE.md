@AGENTS.md

# Leilo (ARK) Sales HQ

Next.js 16 App Router app (React 19, Tailwind v4) with a Neon Postgres database and HubSpot as the source of truth for companies, contacts and orders. The database is `ark-weston-db` on Weston's Vercel team (see `docs/database.md`). The old database (Michael's `leilo` project, `ep-floral-band`) is no longer used by this site: never write to it. Read `AGENTS.md` first: this Next.js version has breaking changes, so check `node_modules/next/dist/docs/` before writing code.

**Current status and history are in [`docs/handoff.md`](docs/handoff.md). Read it before starting any work.**

**The prioritized backlog is in [`docs/backlog.md`](docs/backlog.md). Update an item's status there when its commit lands.**

## Standing rules (always apply)

### HubSpot is read-only
- Never create, update or delete HubSpot companies, contacts, deals, orders, properties, associations or lists.
- The ONLY allowed HubSpot writes are three actions a user triggers by clicking submit in the app: create a note, log a call, create a task. Nothing writes automatically, in the background, or in bulk.
- Do not add any other HubSpot write endpoint, even for a convenient fix.

### The write token
- Those three actions use a separate token, `HUBSPOT_ACTIVITY_WRITE_TOKEN`. The sync token (`HUBSPOT_ACCESS_TOKEN`) is read-only and must never be used for a write.
- The write token is referenced in ONE code file, `src/lib/activity/write.ts` (the env var name is defined in `src/lib/activity/constants.ts`). Do not read it anywhere else.
- `src/lib/activity/write.test.ts` runs on `prebuild` and fails the build if another file uses the token, if the write module touches the read token, or if any PUT/PATCH/DELETE or other write is found. Do not weaken or skip this test.
- The write buttons stay off until the write token env var exists.

### Data problems are flagged, never auto-fixed
- When the app finds bad HubSpot or order data, report it on the Data issues / Needs attention pages (`src/lib/data-issues/`). Do not fix the data, and do not guess (for example, never match DSD partners by name text).
- Weston fixes data through his own HubSpot workflows and scheduled tasks.

### Git
- Push only with the two commands below, and **only after asking Weston and getting a yes**. Never push without being asked. Never force-push.
  1. `git push leilo HEAD:Weston-Branch`
  2. `git push origin HEAD:main`
- After every approved push to `leilo` `Weston-Branch`, also push the same commit to `origin` `main`. Ask Weston once for both. If either push is rejected, stop and tell him.
- Remote `leilo` is https://github.com/malfieri05/Leilo.git. `origin` is a different repo (`westonporter145-afk/ARK-platform---Weston-Version`), Weston's own copy. Push there only as described above, or when Weston names it.
- Do not commit secrets or `.env.local`. Do not commit `.neon`, `.next-start*.log` or `tmp-*` scratch files.

### Phases and approvals
- The feature work is split into 7 phases (see `docs/handoff.md`). **All 7 are done; Weston approved Phases 3 to 7 on Dec 20, 2026.** After each phase, stop, summarize, and wait.
- Do not change existing dashboard numbers or calculations unless asked.

### The main folder's local database is a test branch
Since Dec 25, 2026, `D:\Leilo\.env.local` points at the Neon branch `agent1-goals` (project `ark-weston-db`), not at
production. Keep it there: the local dev server, snapshots and scripts then write only to that branch (table changes,
the Goals seed, the Dec 31 customer count save). Do not point it back at production unless Weston asks. The production
connection lines are kept in `.env.production-db-backup.local`; never print them.

Refresh the branch to a copy of today's production data and tables before a round that needs current numbers (for
example a before/after snapshot), and after any production table change:
1. Stop the local dev server and any script using the branch. Anything written only to the branch is lost.
2. Reset it from its parent: `npx neonctl branches reset agent1-goals --parent --project-id <project ID>` (the project
   ID is in `docs/database.md`). The connection string stays the same, so `.env.local` needs no change.
3. Start the dev server and open a page once; check that it loads.

`agent2-work` belongs to agent 2: never reset it from the main folder except at the start of a new agent 2 round (below).

## Working with two agents
The main agent works in `D:\Leilo` on `Weston-Branch`. Agent 2 works in `D:\ark-agent2` on `agent2/work`, with its dev
server on port 3001 and its own Neon branch, `agent2-work` (in project `ark-weston-db`).

- Each agent works only in its own folder and on its own branch.
- Agent 2 never pushes to `leilo` or to `origin` `main`, and never writes to the production database. Its `.env.local`
  points at the Neon branch; do not change it to production or copy the main folder's file over it.
- Agent 2 commits only to its own branch, and says when the work is ready to merge.
- The main agent merges one branch at a time. After each merge it re-runs the full number snapshot, the tests, the build
  and a senior-reviewer review, then asks Weston before pushing (see Git above).
- Only one agent changes database tables at a time.
- The agents do not work on the same pages or shared pieces (sidebar, cache, sync jobs) at the same time.
- Keep agent 2's worktree and Neon branch between rounds; do not delete them after a merge.
- At the start of each new agent 2 round, reset both to the latest main: move `agent2/work` to the commit on `origin`
  `main` (the same commit as `leilo` `Weston-Branch` after a push), and reset the Neon branch `agent2-work` from its
  parent so it has the current production data and tables. Check first that the worktree has no uncommitted work and
  that everything on `agent2/work` is already merged.

## Definitions (do not redefine)
- Location = the HubSpot company an order is attached to. Account = a chain or single store rolled up. A parent that orders counts as a location.
- Account status = the best status among its locations. It does not use HubSpot Type.
- Every count, tile and table must say whether it counts ACCOUNTS or LOCATIONS.
- Industry always uses the custom `industry_type` property, never HubSpot's standard Industry.
- Details: `docs/directory-definitions.md`, `docs/data-issues.md`.

## Speed rules for new features
Budget and measurements: `docs/perf/` (`budget.md`, `baseline.md`, `after.md`).
- **Cache every page's data.** Put the loader in a `"use cache: remote"` function with `cacheLife("hours")` and
  `cacheTag(SALES_REPORTS_TAG)`, whose first argument is the data version: a plain wrapper calls
  `dataGeneration().then((generation) => xFor(generation, ...))` (see `src/lib/data-generation.ts`;
  `sales-cache.test.ts` checks this). Never clear the cache with `expire: 0`; syncs start a new data version instead.
  Inside a cached function, pass `generation` down: call another loader's `xFor(generation, ...)` or wrap the work in
  `withGeneration(generation, ...)`. A cached body cannot see its caller's version (`data-generation-nesting.test.ts`).
  Do not cache anything private to one person (bookmarks, My Accounts choices); key it by the person or leave it live.
- **Heavy math runs once per sync.** Compute it inside a cached function and, if most people open it, add it to the
  refresh list in `src/lib/sales-warm.ts` (core views block publishing; slow extras go in `laterViews`).
- **Never call HubSpot while a page loads.** Read the synced tables (owners and call outcomes are in
  `hubspot_reference`). Only the note / call / task buttons talk to HubSpot.
- **Lazy-load maps and heavy libraries.** Import Leaflet and its CSS only from map components; load map outlines from
  `src/lib/geo/geojson.ts`. Charts are plain SVG; keep them that way. Draw tables over 500 rows with `ScrollRows`.
- **Run independent queries together**: `Promise.all([sql.query(a), sql.query(b)])`, never `await` inside the array.
- **Time it before pushing**: open the page cold and cached, and after deploying run `npm run perf:live`.

## Config files to edit instead of code
- `src/config/dsd-partners.ts`: DSD partner label / source store / company ID table.
- `src/config/sales-follow-up.ts`: follow-up alert thresholds.
- `src/lib/data-issues/config.ts`: issue owners, properties, titles.

## UI rules
- Toggles and segmented controls use the shared `SlideToggle` (`src/components/slide-toggle.tsx`). See `docs/ark-ui.md`.
- Leaflet map views call `addMapViewResetControl`.
- Match the existing design system (colors, fonts, spacing, light and dark mode). Reuse existing components.
- When editing copy, follow the `unslop` skill in `.agents/skills/unslop/`.

## Commands
- `npm install`, then `npm run dev` (http://localhost:3000)
- Typecheck: `npx tsc --noEmit -p .` (should report no errors; a type error fails the Vercel build)
- Lint: `npx eslint <paths>`
- Tests: `npm test`. The write-token guard alone: `npx tsx --test src/lib/activity/write.test.ts`
- Environment variables are in `.env.local` (copy from the owner; names are in `.env.example`). Never print secret values.

## Verifying changes
- After UI changes, open the page in the browser and check it. After data changes, compare numbers before and after and report them.
- Do not call something done if you did not check it.
- Review every finished feature with the `senior-reviewer` agent (`.claude/agents/senior-reviewer.md`): give it the commit
  range. It reports findings by severity and does not edit code. Fix each real issue as its own commit.

### Number snapshot
Proves a change moved no number it should not. It runs the page loaders directly (Next's cache stubbed out, so every
calculation runs fresh) against the database in `.env.local`, read only, and saves every result as JSON in
`tmp-snapshots/<name>/` (not committed).

- `npm run snapshot:save -- <name>` saves the current code's numbers. `--ref <commit>` runs that commit's code instead
  (copied to a temp folder). `--groups a,b` runs some groups only. "Today" is pinned to 2026-12-21 (`--today` to change).
- `npm run snapshot:compare -- <before> <after>` compares value by value and exits 1 on any difference. `--allow <regex>`
  marks paths whose change is expected (counted apart); fields only in `<after>` are listed as new.
- Groups (`scripts/snapshot/groups.cjs`): `ov` Sales overview, every region × period; `q` QTD and Q1 to Q4 (this year,
  last year) on the overview, channel pages, Accounts and KEHE fill rate; `ch` Direct, DSD, KEHE and UNFI pages, DSD
  partners and map; `fill` KEHE fill rate and stores, chains, channel lists, follow-ups; `dir` Accounts, Locations,
  Distributors directories and detail pages; `rec` distributor order drawers; `rr` Reorder Radar, every rep's My Accounts
  lists, location pages; `xt` velocity and charts per channel, New Customers; `gaps` POD Gaps per location, page counts
  under common filters and per rep, chain roll-ups, each rep's tile; `supply` weeks of supply; `se` global search.
- Syncs change the data every 4 hours, so compare two snapshots taken between the same two syncs. The reliable way:
  snapshot the old commit and the new code back to back, e.g. `npm run snapshot:save -- before --ref <base>`, then
  `npm run snapshot:save -- after`, then `npm run snapshot:compare -- before after`. A full run takes about 20 minutes.
- When a loader's name or arguments change, update `groups.cjs` in the same commit so the snapshot still covers it.
