# Speed project: after

Code at the end of the project (see the commit list in `docs/handoff.md`). Compare with `baseline.md`.

## Live timings (measured after the deploy)

Re-timed Dec 23 after the deploy of c5ca58d, with `scripts/perf-browser.js`: live site, signed in, Chrome window in
front, a 1440×900 frame (390×844 for phone). Each page loaded once first (not counted), then 5 runs (phone 3). A run
was thrown away if the window was hidden or not in front, or if any frame took over 250 ms (none were). "Ready" =
the first screen has no loading placeholder; "full" = no loading placeholder left anywhere on the page. Values are
p50/p95 in ms. "Before" is the baseline desktop p50 (`baseline.md`). Raw numbers: `live-after-2.txt`.

An earlier run of this table (Dec 23, morning) read about 0.9 s on most pages. That was wrong: the Chrome window was
behind other windows, so new frames came only about once a second. It is replaced here; the extra data-version lookup
was not the cause and was not changed.

| Page | before (desktop p50) | desktop ready | desktop full | phone ready | phone full |
|---|---:|---:|---:|---:|---:|
| My Accounts | 527 | 499/558 | 499/558 | 491/538 | 491/538 |
| Sales overview | 623 | 469/525 | 469/525 | 469/508 | 469/508 |
| Direct | 431 | 468/490 | 490/596 | 167/482 | 474/482 |
| DSD | 719 | 218/538 | 514/538 | 160/186 | 476/478 |
| KEHE | 957 | 186/473 | 477/537 | 173/188 | 475/486 |
| UNFI | 980 | 181/453 | 181/453 | 177/240 | 177/240 |
| Accounts | 1,425 | 487/528 | 487/528 | 439/462 | 439/462 |
| Chain Accounts | 566 | 449/506 | 449/506 | 463/466 | 463/466 |
| Reorder Radar | 959 | 463/479 | 463/479 | 465/480 | 465/480 |
| New Customers | 1,014 | 465/539 | 465/539 | 449/482 | 449/482 |
| Retailer map | 913 | 476/575 | 476/575 | 484/547 | 484/547 |
| Distributors | 1,485 | 176/484 | 176/484 | 179/443 | 179/443 |
| Stock Status | 705 | 474/530 | 474/530 | 472/609 | 472/609 |
| DSD map | 274 | 157/198 | 157/198 | 153/172 | 153/172 |
| Lead gen | 6,299 | 2,400/2,565 | 2,400/2,565 | 2,382/2,399 | 2,382/2,399 |
| Finance | 641 | 465/485 | 465/485 | 489/527 | 489/527 |
| Users | 970 | 152/157 | 152/157 | 156/160 | 156/160 |
| Store list (Locator) | 629 | 479/496 | 479/496 | 527/548 | 527/548 |
| Needs attention | 1,150 | 170/178 | 170/178 | 152/171 | 152/171 |
| Data issues | 7,320 | 476/657 | 476/657 | 462/565 | 462/565 |
| Account detail | 501 | 466/483 | 466/483 | 473/544 | 473/544 |
| Chain detail | 2,856 | 466/588 | 466/588 | 485/488 | 485/488 |
| Location detail | 498 | 446/1,044 | 446/1,064 | 320/490 | 320/490 |
| Distributor detail | 2,492 | 445/486 | 445/486 | 479/489 | 479/489 |

Lead gen is the one page still over 1 s (2.4 s): it was 6.3 s before. Other pages (Ark brain, SKUs, Spins, Promo
calendar, Brand, Order tracking, Customer service, Sources) were 0.2 to 0.9 s before and after.

First visit to a view nobody had opened (live, Dec 23 after the deploy, ms: first screen / stream finished / fully
loaded; then a repeat visit's first screen):

| View | first visit | repeat |
|---|---|---:|
| Sales overview, custom Sep 4 to Dec 21 | 4,974 / 10,328 / 10,339 | 495 |
| KEHE, same range | 2,482 / 3,881 / 3,888 | 160 |
| DSD, same range | 2,330 / 2,728 / 2,905 | 178 |
| Direct, same range | 2,776 / 5,379 / 5,460 | 167 |
| DSD, one partner (Alabev), same range | 1,038 / 980 / 1,038 | 511 |
| Sales overview, All time (preloaded after each sync) | 465 / 293 / 465 | 506 |
| KEHE, All time (preloaded) | 452 / 187 / 452 | 441 |

Baseline first visits: Sales overview quarter 11.1 s, KEHE quarter 30 s (timed out), Direct quarter 5.7 s, DSD quarter
2.6 s, one DSD partner 1.5 s, Sales overview All time 16.7 s.

**What this shows**
- The slow outliers are gone: no page hit the 30 s limit (before, 8 did on at least one run), and the p95 of
  Accounts, Distributors, Chain and Distributor detail, Needs attention and Reorder Radar (phone) is now under 1.3 s.
- ~~Pages that were already fast got slower (about 0.9 s now).~~ Wrong: a measuring artifact (see the top of this file).
- Data issues stayed at about 7.5 s because its data was not cached after all: all 13 lists together (about 3 MB) were
  too large for one shared cache entry, so every visit rebuilt them (7.1 to 7.4 s, repeat visits too; the page itself
  was only 66 KB compressed). Fixed later by keeping each list as its own entry: see "Follow-up fixes" below.
- ~~First visit to a custom range nobody had opened: 0.6 to 0.9 s.~~ Wrong: those links had `from` and `to` but not
  `range=custom`, so the app ignored the dates and showed the year-to-date view, which was already cached. With
  `range=custom`, measured Dec 23 on the live site (first visit / repeat, ms, desktop):

  | View (Oct 2 to Dec 22, nobody had opened it) | first screen | fully loaded | repeat first screen |
  |---|---:|---:|---:|
  | Sales overview | 5,749 | 10,642 | 1,019 |
  | KEHE | 2,654 | 4,409 | 379 |
  | DSD | 1,937 | 2,918 | 1,171 |
  | Direct (after Sales overview had loaded shared parts) | 673 | 673 | 176 |
  | DSD, one partner (Alabev), year to date | 1,713 | 1,713 | 948 |
  | DSD, one partner, the same custom range | 1,141 | 1,141 | 528 |
  | Sales overview, All time (preloaded after each sync) | 857 | 857 | 852 |
  | KEHE, All time (preloaded) | 838 | 838 | 846 |

  So first visits to new ranges are faster than the baseline (Sales overview quarter 11.1 s, KEHE quarter 30 s
  timeout, DSD quarter 2.6 s) but not 0.6 to 0.9 s. The one-partner page finishes on the server in 0.4 to 0.5 s on a
  repeat visit; the rest is the browser drawing the territory map.
- Right after the deploy (empty cache) some first visits were slow while the refresh filled the cache; those runs are
  not in the table because the measuring tab was also in the background then.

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

## Follow-up fixes (Dec 23)

| Fix | Measured |
|---|---|
| Data issues: each list is its own shared cache entry; the page sends every count and the first 100 rows of each list, "Show 100 more" loads the rest, CSV and API unchanged | local production build, cached: page 51 to 55 ms, `/api/data-issues` counts 17 to 43 ms (live before: 7.1 to 7.4 s on every visit). First build after a sync 10.6 s, done by the refresh job. Page 942 KB raw, about 106 KB compressed |
| Distributor-name check in retailer rollups: plain text pieces instead of one long pattern | database time for a cold Sales overview custom range: 4.96 s → about 4.05 s (7 of 32 queries use it; its account scan 195 → 87 ms) |

Why first visits to a new custom range are still 2 to 6 s: the Sales overview runs 32 queries for a new range. Run
one at a time they cost about 4 s of database time (KEHE 2.0 s, Direct 2.2 s, DSD 0.6 s), and running them together
does not help much on a small database. Only 0.4 s of that does not depend on the dates, and removing queries that run
twice would save about 0.5 s. A pre-computed monthly summary would not cover a range that starts or ends mid-month
without changing how the numbers are calculated, so it was not added.

Timing tool: `scripts/perf-browser.js` (paste into a signed-in tab kept in front). It records first screen ready,
stream finished and fully loaded per run, and throws away runs taken while the window was hidden or not in front.

## New pages (Dec 24): POD Gaps, weeks of supply, Goals, Gaps panels

Local production build (`npm run build`, `next start -p 3100`), signed in, Chrome. "First visit" is the first request
after starting the server (empty cache), timed as the whole page response with `fetch`; "again" is the next request.
"Ready" and "full" are p50/p95 of 3 runs with `scripts/perf-browser.js` (1440×900, phone 390×844), cache warm. Local
numbers; not comparable with the live table above.

| Page | First visit (ms) | Again (ms) | Desktop ready / full | Phone ready / full | Page size |
|---|---:|---:|---:|---:|---:|
| POD Gaps (`/pod-gaps`) | 12,504 | 99 to 106 | 147/157 / 147/157 | 156/161 / 156/161 | 569 KB |
| Stock Status / Fill Rates (with weeks of supply) | 3,065 | 137 | 217/231 / 217/231 | 178/199 / 178/199 | 1,381 KB |
| Account page with Gaps panel (Sprouts) | 4,865 | 355 | 94/213 / 395/429 | | 490 KB |
| Location page with Gaps panel (Sprouts #656) | 1,302 | 182 | 74/167 / 187/216 | | 143 KB |
| KEHE distributor page (weeks of supply) | 5,235 | 251 | 65/74 / 259/290 | | 473 KB |
| My Accounts (Gaps in your book tile) | 2,795 | 128 | 158/185 / 158/185 | | 159 KB |
| Goals (`/goals`) | 171 | 9 to 15 | (too little text for the timer) | | 46 KB |

- The POD Gaps first visit (12.5 s) is the once-per-data-version build: one nationwide query (about 3.2 s of database
  time on a warm database) plus the first-request costs of a fresh server. The refresh job builds it after every sync
  (`laterViews` in `src/lib/sales-warm.ts`, first in the list, then weeks of supply), so people get the cached copy.
  The cached snapshot is 2.7 MB of JSON, packed to about 0.4 MB; unpacking takes about 10 ms per request, and the page
  works out every location's gaps in about 30 ms.
- Weeks of supply: one cached entry per data version; its queries take about 1 s on a warm database.
- The account, location, distributor and My Accounts first visits include their existing loaders, which were cold
  too; the new parts read the two shared snapshots above.

## Product Fit (Dec 24)

Same setup as "New pages" above (local production build, signed in, Chrome, whole page response with `fetch`).

| Page | First visit (ms) | Again (ms) | Page size |
|---|---:|---:|---:|
| POD Gaps (`/pod-gaps`), first request after starting the server | 8,747 | 155 | 606 KB |
| POD Gaps, Show all never-ordered types | | 187 | 646 KB |
| POD Gaps, Product type: Kava powder | | 142 | 428 KB |
| Admin > Product Fit (`/admin/product-fit`) | 274 | 171 | 160 KB |
| Account page with Gaps panel (Sprouts) | 4,846 | 328 | 491 KB |

## Speed round 2 (Dec 26, 2026)

Commits `b08e6d0..` (see `docs/handoff.md`). Audit used for the plan: `speed-audit.md`. Local numbers are on the 1 CU
test branch `agent1-goals`, from this machine (so they include about 90 ms of network per query that Vercel does not
pay). Live numbers use `scripts/perf-live-browser.js` (`README.md`).

### Live, before the round (`b08e6d0`, Dec 26 06:29 UTC)

Cached p50 / p95 and run 1 (first visit), whole page with every streamed section, ms.

| Page | Cached p50 | Cached p95 | First visit |
|---|---:|---:|---:|
| Sales | 302 | 1,820 | 515 |
| Retailer Map | 2,238 | 7,678 | 36,352 |
| Lead Gen | 2,396 | 2,542 | 3,350 |
| Stock Status | 516 | 630 | 4,307 |
| DSD, one partner | 224 | 243 | 41,312 |
| Chain account | 522 | 558 | 14,574 |
| Customer Service | 376 | 621 | 1,067 |
| Store List | 437 | 485 | 1,270 |
| Finance | 342 | 370 | 437 |
| POD Gaps | 420 | 704 | 581 |
| My Accounts | 431 | 532 | 752 |
| Most other pages | 110 to 300 | | |

New custom range, first visit: Sales 11,009, Direct 5,599, DSD 2,779, KEHE 3,958 ms. Cached again: 180 to 230 ms.
JavaScript, compressed: 566 to 643 KB per page (Sales 603 KB).

### What changed, measured locally

| Change | Before | After |
|---|---:|---:|
| Velocity query, Sales YTD (alone) | 4,660 ms | 3,300 ms (3,900 once Postgres has statistics on the new column) |
| Cohort chart query, Direct YTD | 1,518 ms | 364 ms |
| Needs Attention follow-up query | 5,400 ms | 800 ms |
| Customer Service tab names | 11,900 ms (both boards, 10,663 tickets) | 41 ms |
| Lead Gen lists | 1,560 ms every visit | shared per data version, preloaded |
| Cold custom-range Sales overview | 53 queries, 4.5 to 5.7 s | 42 queries, about 3.4 s |
| Refresh job: new numbers ready to publish | about 53 s | about 42 s |
| Refresh job: whole run | 135 s (audit) | 139 s, with 5 more views; cutoff 255 s |
| Database driver and Node crypto in browser JavaScript | 2 chunks, about 630 KB raw | none |
| Sidebar logo | 88 KB PNG | 19 KB WebP, same pixels |

The cold custom range is CPU-bound: its queries need about 3.9 s of database time and the database has one processor.
The rest of the gap needs saved per-line facts: `daily-totals-proposal.md`.

### Number snapshot (`b08e6d0` against `599bbad`, test branch, Dec 26)

All 11 groups ran with no errors: 5,574,648 values compared. Every difference is order only: sorting each list makes
all values identical, to 6 decimal places. 121 results changed order, of three kinds:
- Velocity trend rows are now sorted by month, then kind. The chart draws each kind as its own line.
- Lists whose query has no `ORDER BY` (overview tier lists, Reorder Radar, New Customers, follow-ups, distributor flavors,
  rep lists) come back in a different order. The faster industry lookup (`0ddb7cd`) changed the database's plan; the
  old code gave the same order on two runs. The pages sort these lists before showing them, so only rows with equal
  sort values can trade places (seen once: two follow-ups both named Colorado Beverage Company).
- Cohort chart sums differ in the 12th decimal place (added in a different order); shown rounded to cents.

The snapshot found one bug on the way, in the shared-reads copy (`599bbad`): copied dates failed `instanceof` checks
when a test replaces `Date`. Production was not affected.
