# Speed project: after

Code at the end of the project (see the commit list in `docs/handoff.md`). Compare with `baseline.md`.

## Live timings: to be taken after the deploy

The live site still runs the old code until the push, and a signed-in timing needs the real site (local servers
cannot sign in without a password). Right after the deploy, run the same two measurements as the baseline:

1. The in-browser method from `baseline.md` (first screen ready, desktop 5 runs and phone 3 runs, every page, the same
   filters), and
2. `ARK_PERF_COOKIE="..." npm run perf:live`, which saves `docs/perf/live-<time>.md`.

The two methods measure different things: the in-browser method stops when the first screen is ready, perf:live
times the full streamed page from outside a browser. Compare each only with itself. perf:live has no baseline from
before the project (it was written during it), so its first run after the deploy becomes its baseline.

The table below then gets its "after" columns. Until then, the "after" figures here are what the code guarantees,
not measurements, and are marked as such.

| Page / situation | before p50 / p95 (live, measured) | after (expected from the code, to be measured) |
|---|---|---|
| Sales overview and channel pages, YTD/MTD, cached | 0.43 to 0.98 s / 0.94 to 1.8 s | about the same; no database query on the visit |
| Same pages, first visit after a sync | 2 to 17 s (cache cleared by every sync) | same as cached: the previous numbers are served until the new ones are loaded |
| All time, California, Southeast (YTD), first visit after a sync | 5.2 to 16.7 s | cached time: the refresh loads them after publishing |
| Accounts list | 1.43 s / 1.51 s (never cached) | cached read (expect under 0.5 s) |
| Distributors list | 1.49 s / 31 s (never cached) | cached read |
| Chain account detail | 2.86 s / 18.5 s | cached read after the first visit per data version |
| Distributor detail | 2.49 s / 29.2 s | cached read after the first visit per data version |
| Data issues | 7.32 s / 30.3 s | cached read (loaded by the refresh) |
| Needs attention | 1.15 s / 7.4 s | cached read |
| My Accounts, detail pages, Users | included a live HubSpot call (170 to 290 ms) | no HubSpot call |
| Every page, first visit of a browser | downloaded 1.1 MB of logos | 27 KB |
| Custom ranges, single DSD partner, other filters, first visit | 1.5 to 11 s | **unchanged** (computed on first visit, then cached for the data version) |

## Database work per cached page visit (from the code, checked by reading each path)

Pages that still query on every visit because they show something private or live: My Accounts (the person's rep
grant, owner list) and detail pages (activity feed, contacts, summary).

| Step | before | after |
|---|---:|---:|
| Invite check in the proxy | 1 query per server per minute | 0 (signed 5-minute pass in a cookie) |
| Admin flag for the menu | 1 query every page | 0 (from the pass) |
| Header sync badge | 2 queries every page | 0 (shared cache, at most 1 minute old) |
| Data version state | (did not exist) | 0 on the visit; one small query about every 30 s in the background |
| Organization id lookup | 1 per uncached loader | 1 per server |
| Sales overview Active Distributor counts | 1 to 2 queries every visit | 0 (shared, per data version) |
| HubSpot owner list / call outcomes | 1 to 2 HTTP calls to HubSpot | 1 small query, only where the page shows them |

A page that is fully cached now runs no database query at all, so it does not wake a sleeping database.

## JavaScript per page (compressed, first load, production build of each version)

Same build method for both (`next build`, then summing the gzip size of each route's first-load chunks):

| Page | before JS KB (gzip) | after JS KB (gzip) |
|---|---:|---:|
| / | 376 | 377 |
| /_not-found | 134 | 135 |
| /accounts | 468 | 469 |
| /accounts/[id] | 467 | 469 |
| /accounts/enrichment | 378 | 379 |
| /admin/data-issues | 378 | 379 |
| /admin/needs-attention | 382 | 384 |
| /admin/users | 432 | 434 |
| /brand | 378 | 379 |
| /chain-accounts | 430 | 432 |
| /customer-service | 382 | 383 |
| /direct | 376 | 377 |
| /distributors | 468 | 469 |
| /distributors/[id] | 477 | 478 |
| /dsd | 376 | 377 |
| /dsd-map | 432 | 434 |
| /finance | 466 | 468 |
| /kehe | 376 | 377 |
| /lead-gen | 465 | 466 |
| /locations/[id] | 467 | 469 |
| /locator | 379 | 380 |
| /login | 212 | 214 |
| /my-accounts | 468 | 469 |
| /new-customers | 450 | 451 |
| /order-tracking | 378 | 379 |
| /pipeline | 378 | 379 |
| /products | 378 | 379 |
| /promo-calendar | 380 | 381 |
| /reference/ark-brain | 378 | 379 |
| /reference/business-structure | 379 | 380 |
| /reorder-radar | 468 | 469 |
| /retailer-map | 433 | 435 |
| /sales | 485 | 487 |
| /sales/direct | 485 | 487 |
| /sales/dsd | 485 | 487 |
| /sales/kehe | 485 | 487 |
| /sales/unfi | 485 | 487 |
| /skus | 380 | 381 |
| /sources | 381 | 383 |
| /spins | 380 | 381 |
| /stock-status | 397 | 398 |
| /team | 378 | 379 |
| /territories | 378 | 379 |
| /unfi | 376 | 377 |

The only change is +2 KB on every page for Speed Insights. The map split moved the state heat map's outline loader
out of the Leaflet module; that module was already in a separate chunk loaded with the chart, so first-load JavaScript
did not change. The images (1.1 MB to 27 KB) and the preloaded heading font are not JavaScript and are not in this table.

## Number check

The full snapshot (every total and list: Sales overview, every channel page and period including a quarter and
custom ranges, Accounts/Locations, Distributors, KEHE fill rate, Stock Status, Reorder Radar, My Accounts per rep,
New Customers, velocity, charts, search) was run on the old code and the new code against the same data, each in
its own checkout:

| Group | What it covers | Values compared | Before vs Phase 2 code | Before vs Phase 3–6 code | Before vs review fixes |
|---|---|---:|---:|---:|---:|
| rr | Reorder Radar | 795,689 | 0 different | 0 different | not touched |
| ov | Sales overview, all periods, regions | 579,751 | 0 | 0 | 0 |
| ch | Channel pages (Direct, DSD, KEHE, UNFI), periods incl. quarter | 115,620 | 0 | 0 | not touched |
| fill | KEHE fill rate, Stock Status | 124,762 | 0 | 0 | not touched |
| dir | Accounts, Locations, Distributors, detail pages | 1,307,736 | 0 | 0 | not touched |
| rec | My Accounts per rep, New Customers | 340,738 | 0 | 0 | not touched |
| xt | Velocity, charts, POD views, extras | 88,801 | 0 | 0 | not touched |
| se | Search | 5,656 | 0 | 0 | 0 |

The snapshot runs every cached function uncached (Next's cache is stubbed), so it proves the calculations are
unchanged. It does not test which data version a cached copy is filed under; `data-generation-nesting.test.ts` and
`sales-cache.test.ts` cover that.

## Checks on the final code

- `npm test`: 525 tests, 524 pass. The one failure ("writes header dates as month/day/year") fails the same way on
  the code from before the project.
- `npx tsc --noEmit -p .`: clean. ESLint: no new problems (the repo's 98 existing ones are in files this project did
  not touch). `npm run build` (with the write-token guard): passes.
- Local production build, signed in: every sidebar page answered 200 with no server errors; repeat visits to
  Accounts 0.56 s, Distributors 0.22 s, DSD 0.16 s (local, not comparable with the live table).
- Light and dark, desktop and 390 px phone width: checked Sales overview, Direct, Accounts, Distributors, Store list,
  Data issues. The Store list loads 100 more rows on each scroll.
