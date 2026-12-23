# Speed baseline (before the speed project)

Measured on Dec 23, 2026 against commit `3e4127e` (the code live at the time), signed in as an admin.

## How it was measured

- **Live site, in a real browser (Chrome), one page at a time.** Each run loads the page in a hidden 1440×900 frame
  (390×844 for phone) and stops the clock when nothing in the first screen is still loading (no loading placeholder
  or `aria-busy` element inside the viewport). That is "time until the first screen is ready", not just first byte.
- **Cached visit**: 5 runs per page on desktop and 3 on phone, after a first load. p50 and p95 are taken over the runs.
  With so few runs, p95 is the slowest run.
- **First visit**: the first load of a filter nobody had opened since the last sync (nothing cached for it).
- A run that did not finish in 30 s counts as 30 000 ms (marked "t" in the raw files).
- Raw files: `live-base-cached.txt`, `live-base-phone.txt` and `live-base-filters.txt` below.

## Cached visits, every sidebar page and detail page (ms to the first screen)

| Page | desktop p50 | desktop p95 | phone p50 | phone p95 | HTML+data KB (gzip) | JS KB |
|---|---:|---:|---:|---:|---:|---:|
| /my-accounts | 527 | 674 | 554 | 721 | 18.7 | 460.2 |
| /sales | 623 | 937 | 716 | 1020 | 58.7 | 478.6 |
| /sales/direct | 431 | 1769 | 494 | 979 | 46.2 | 478.6 |
| /sales/dsd | 719 | 1013 | 360 | 1012 | 64.9 | 522.7 |
| /sales/kehe | 957 | 1000 | 959 | 985 | 49.4 | 478.6 |
| /sales/unfi | 980 | 1008 | 971 | 30034 | 20.2 | 478.6 |
| /accounts | 1425 | 1512 | 1396 | 30014 | 22.3 | 460.1 |
| /chain-accounts | 566 | 627 | 655 | 30977 | 24.1 | 421.6 |
| /reorder-radar | 959 | 980 | 987 | 12831 | 22.4 | 460.5 |
| /new-customers | 1014 | 1018 | 511 | 1001 | 19.6 | 442.2 |
| /retailer-map | 913 | 1584 | 785 | 847 | 175.2 | 424.6 |
| /distributors | 1485 | 31000 | 1309 | 1331 | 25.1 | 460.4 |
| /stock-status | 705 | 3307 | 543 | 1001 | 77.7 | 386.5 |
| /dsd-map | 274 | 436 | 298 | 314 | 20.4 | 423.7 |
| /lead-gen | 6299 | 23373 | 5201 | 7886 | 54.8 | 456.8 |
| /reference/ark-brain | 283 | 354 | 473 | 554 | 61.6 | 367.2 |
| /skus | 313 | 432 | 280 | 293 | 11.7 | 369.3 |
| /spins | 313 | 1050 | 372 | 385 | 17.7 | 369.1 |
| /promo-calendar | 561 | 30999 | 345 | 976 | 19.3 | 368.7 |
| /brand | 263 | 995 | 264 | 285 | 10.2 | 367.2 |
| /order-tracking | 296 | 1009 | 279 | 283 | 20.7 | 367.2 |
| /customer-service | 639 | 901 | 605 | 699 | 17.5 | 370.9 |
| /finance | 641 | 820 | 720 | 30262 | 25.6 | 458.7 |
| /admin/users | 970 | 1000 | 1028 | 3455 | 10.9 | 423.5 |
| /sources | 296 | 340 | 415 | 487 | 15.2 | 370.6 |
| /locator | 629 | 763 | 657 | 858 | 46.3 | 368 |
| /admin/needs-attention | 1150 | 7412 | 624 | 7740 | 10.7 | 371.7 |
| /admin/data-issues | 7320 | 30338 | 7338 | 18198 | 63.8 | 367.2 |
| /accounts/<account> | 501 | 30006 | 509 | 550 | 9 | 459.7 |
| /accounts/<chain> | 2856 | 18465 | 2804 | 2918 | 53.1 | 459.7 |
| /locations/<location> | 498 | 30993 | 275 | 932 | 8.9 | 459.7 |
| /distributors/<distributor> | 2492 | 29153 | 2463 | 2467 | 78 | 470.2 |

`<chain>` is a chain account (Down to Earth). JS KB is what the browser downloads (compressed) for the page.
The first byte arrives in about 30 ms on every page: the page frame is pre-built, and the data streams in after it.

## First visits after a sync (filters nobody had opened yet), desktop

| View | first visit | repeat visit |
|---|---:|---:|
| Sales overview, All time | 16 695 | 577 |
| Sales overview, Oct 1 to today (quarter) | 11 120 | 493 |
| Sales overview, California | 6 545 | 548 |
| Sales overview, Southeast | 5 861 | 602 |
| Direct, All time | 13 462 | 282 |
| Direct, quarter | 5 732 | 267 |
| Direct, California | 5 175 | 299 |
| DSD, All time | 5 057 | 369 |
| DSD, quarter | 2 634 | 467 |
| KEHE, All time | 7 215 | 330 |
| KEHE, quarter | 30 000 (timed out) | 327 |
| DSD, one partner (Alabev) | 1 490 | 1 013 |
| Accounts, MTD | 1 368 | 1 362 (not cached: every visit recomputes) |
| Distributors, MTD | 3 972 | 1 297 (not cached) |
| MTD views (preloaded after each sync) | 330 to 770 | 270 to 980 |

The app has no quarter button: a quarter is a custom range, so its first visit is always a cold one.

## Where the time goes (audit)

- **Login and invite check**: every page load read the invite list from the database for the admin menu flag, and the
  invite check read it once a minute per server. About 40 ms per read from a laptop, 5 to 15 ms on Vercel, and it
  woke a sleeping database even on pages that were otherwise cached.
- **Header sync badge**: 2 database round trips on every page load (organization id, then the sync times).
- **Live HubSpot calls during page loads**: My Accounts (owner list), every account/location/distributor detail page
  (owner list and call outcomes for the activity panel) and Admin > Users. About 170 ms (owners) and 120 ms
  (outcomes) each, and a HubSpot outage would slow those pages.
- **Lead gen** calls the HeyReach and Symbo APIs live (6.3 s p50). Not changed: that page is a live view of those tools.
- **Queries one after another that could run together**: four `Promise.all` lists awaited their first query before
  starting the second (Sales overview Active Distributor counts, Chain Accounts, channel health, store commerce),
  the activity panel loaded its 4 reads in a row.
- **N+1 queries**: none found in page loads.
- **Large columns**: no page query selects raw sync payloads (`raw` columns are read only by the sync and cleanup jobs).
- **Pooled connection**: yes. `DATABASE_URL` is Neon's `-pooler` host (over Neon's HTTP driver); the direct URL is
  used only for schema changes.
- **Fluid compute**: on by default for this project (created after Apr 2025); not set in `vercel.json`.
- **Is Neon going to sleep?** Yes. pg_stat_statements was reset at 17:06:40 UTC, which is when the compute last
  started, after an idle period. The 2-minute pre-load check reads only a saved marker and never the database, so it
  does not keep Neon awake. A wake-up costs a few hundred ms on the first query (local test: 157 ms first, 54 ms next).
- **Cached and pre-loaded pages**: Sales overview and the 4 channel pages (YTD and MTD, nationwide), Reorder Radar,
  New Customers, My Accounts, distributor velocity, the DSD map and search were cached and pre-loaded after each sync.
  **Not cached**: Accounts/Locations lists, account/location/distributor detail pages, Distributors, Data issues,
  Needs attention, Users, Finance, Lead gen, Locator, Retailer map, Order tracking, Promo calendar, SKUs, Sources,
  Customer service, SPINS. Chain Accounts used a per-server cache only. Every sync **cleared** the shared cache
  (`expire: 0`), so the first visitor to each view after a sync waited for it to be rebuilt.
- **Map and chart code**: Leaflet's code loads only when a map shows, but the Sales pages' state heat map imported its
  outline loader from the DSD map module, which brought that module and `leaflet.css` into every Sales page. Charts
  are hand-written SVG (no chart library), so there is no chart library to split.
- **Big downloads**: `Direct LOGO.png` (662 KB, 1240 px, shown at 16 to 32 px) and `chatbot logo.png` (479 KB, shown
  at 56 px) were downloaded on every first visit: 1.1 MB. The Univers heading font is not preloaded.
- **Tables over 500 rows**: none render 500+ rows at once. The lists page at 10 to 50 rows; Order tracking and the
  Locator cap at 500; the Retailer map sends 1 MB of HTML (all stores for the map).

## Slowest database queries (pg_stat_statements, Dec 23 17:06 to 17:35 UTC)

Most of this window is my own snapshot runs, which load every view, so totals show what a cache miss costs.

| # | Query family | Used by | Calls | Total s | Mean ms | Worst ms |
|---:|---|---|---:|---:|---:|---:|
| 1 | velocity `scoped`/`pl` | Velocity panels on every sales page, distributor velocity | 32 | 385 | 12 027 | 23 201 |
| 2 | directory `account_root` + rows | Accounts, Locations, detail pages, My Accounts | 35 | 228 | 6 524 | 9 625 |
| 3 | directory `account_root` (accounts rows) | Accounts list, Distributors | 19 | 104 | 5 468 | 8 984 |
| 4 | channel hero (`hubspot_industry`) | Sales overview / channel tiles | 38 | 97 | 2 562 | 9 899 |
| 5 | directory `account_root` (locations rows) | Locations list, chain detail | 24 | 89 | 3 690 | 9 623 |
| 6 | channel overview (`hubspot_industry`) | channel pages | 85 | 87 | 1 024 | 2 334 |
| 7 | directory `account_root` (data issues) | Data issues | 4 | 69 | 17 267 | 26 833 |
| 8 | method totals (`split_part(tags)`) | Sales overview hero, Needs attention | 12 | 64 | 5 305 | 7 378 |
| 9 | trends (`hubspot_industry`) | Sales overview trends | 6 | 62 | 10 326 | 18 884 |
| 10 | POD lines (`scoped` orders) | POD counts | 32 | 60 | 1 883 | 8 067 |
| 11 | channel accounts | channel pages | 38 | 60 | 1 578 | 3 631 |
| 12 | POD lines by SKU | POD counts | 32 | 58 | 1 800 | 7 525 |
| 13 | revenue totals by period | Sales overview | 26 | 58 | 2 212 | 3 976 |
| 14 | channel rest | channel pages | 7 | 52 | 7 417 | 9 225 |
| 15 | POD lines (cohort) | cohort chart | 7 | 51 | 7 243 | 10 916 |
| 16 | directory detail | chain account detail | 6 | 50 | 8 279 | 11 385 |
| 17 | monthly buckets | trend charts | 12 | 48 | 3 992 | 6 497 |
| 18 | channel trends | channel pages | 6 | 47 | 7 891 | 9 554 |
| 19 | industry breakdown | Sales overview | 12 | 47 | 3 893 | 23 923 |
| 20 | channel below-the-fold | channel pages | 10 | 46 | 4 586 | 9 184 |

**Indexes.** `EXPLAIN ANALYZE` of the top queries shows the existing indexes are used for orders and order lines
(organization + ship date). The time goes into computing per-line classifications in CTEs, hash joins on regular
expressions, and the recursive chain-root walk over all accounts (`accounts`: 139 k sequential scans,
`hubspot_company_lookup`: 92 k). These scan small tables (thousands of rows) many times; an index would not change
the plan. **No missing index would materially help**, so none was added. The fix is to compute each view once per sync
and keep it (Phase 3).

## Biggest time sinks, ranked

1. **Every sync cleared the cache**, so the first visitor to each view after a sync waited 2 to 17 s (All time,
   regions, quarters, distributor and chain pages), and 30 s timeouts happened.
2. **Pages that were never cached**: Accounts (1.4 s every visit), Distributors (1.3 to 1.5 s), chain account detail
   (2.8 s), distributor detail (2.5 s), Data issues (7.3 s).
3. **Heavy queries behind each cache miss**: velocity (5 to 23 s), directory roll-ups (4 to 9 s), Data issues (17 s).
4. **Database work on every click**: the admin flag read, the sync badge's 2 round trips, the organization id lookup,
   and the uncached Active Distributor counts on Sales overview. These also woke the database from sleep.
5. **Live HubSpot calls** on My Accounts, detail pages and Users (about 170 to 290 ms each).
6. **1.1 MB of oversized logo images** on every first visit, and the map module on every Sales page.
