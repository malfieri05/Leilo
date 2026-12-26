# Speed docs

| File | What it holds |
|---|---|
| `budget.md` | Targets for every page, and which pages miss them |
| `baseline.md`, `after.md` | Measurements before and after each speed round |
| `speed-audit.md` | Agent 2's read-only audit of Dec 26, 2026: every page, query, the warm-up, bundles, old code, settings |
| `daily-totals-proposal.md` | A proposal only: saved daily totals to make new custom ranges fast |
| `live-*.md`, `live-*.txt` | Raw output of live timing runs |

## Timing the live site without a cookie

`scripts/perf-live-browser.js` times the live site from inside a signed-in browser tab, so no session cookie is copied,
pasted or printed. It downloads each page the way a browser's first request does, including every section that streams
in afterwards, and reports when the slowest section arrived.

1. Open any page of https://ark-platform-weston-version.vercel.app in a tab where you are signed in.
2. Paste the whole file into that tab's console (or run it with a browser tool's "run JavaScript" command).
3. Start a run. It works in the background, so the command returns at once:
   - `arkLive.start()`: every sidebar page, Goals, Lead Gen, POD Gaps, the admin pages, and one chain, account,
     location and distributor page. 5 runs each.
   - `arkLive.start({ runs: 3, pages: ["/sales", "/goals"] })`: some pages only.
   - `arkLive.start({ customRanges: true })`: first visits to a custom date range nobody has opened (Sales, Direct,
     DSD, KEHE), with new random dates each time.
4. `arkLive.status()` shows progress. When it says done, `arkLive.table()` returns a Markdown table.

Run 1 of each page is the first visit; runs 2 to N are cached visits, reported as p50 and p95. To time first visits
after a deploy or a sync, start the run within a minute of the deploy, before the 2-minute warm-up check has loaded
the pages.

`npm run perf:live` (`scripts/perf-live.mjs`) does the same from a terminal but needs a session cookie in
`ARK_PERF_COOKIE`. Prefer the browser script.

## Profiling a cold page locally

These run the page loaders against the database in `.env.local` (the test branch), with Next's cache stubbed out:

- `npm run snapshot:save` and `snapshot:compare`: numbers, not timings. See CLAUDE.md.
- Timing one page's queries: load `scripts/snapshot/hook.cjs` with `tsx --env-file=.env.local -r`, call the loaders,
  and wrap each driver query object's `execute` to record its time (`src/lib/db.ts` shows how query objects run).
  Run each query alone with `EXPLAIN (ANALYZE, BUFFERS)` for the database time without network transfer.
