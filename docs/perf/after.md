# Speed project: after

Code at the end of the project (see the commit list in `docs/handoff.md`). Compare with `baseline.md`.

## Live timings (measured after the deploy)

Same method as the baseline: live site, signed in, Chrome, a hidden 1440×900 frame (390×844 for phone), clock stops
when the first screen has no loading placeholder. Desktop 5 runs, phone 3, after a first load. Any run during which the
measuring tab was in the background was thrown away and repeated (Chrome slows background tabs). Raw numbers:
`live-after-cached.txt`. Milliseconds to the first screen; "t" = hit the 30 s limit.

| Page | desktop p50 before → after | desktop p95 before → after | phone p50 before → after | phone p95 before → after |
|---|---|---|---|---|
| My Accounts | 527 → 916 | 674 → 1,073 | 554 → 916 | 721 → 918 |
| Sales overview | 623 → 884 | 937 → 922 | 716 → 876 | 1,020 → 916 |
| Direct | 431 → 886 | 1,769 → 918 | 494 → 887 | 979 → 914 |
| DSD | 719 → 553 | 1,013 → 871 | 360 → 610 | 1,012 → 745 |
| KEHE | 957 → 868 | 1,000 → 914 | 959 → 872 | 985 → 913 |
| UNFI | 980 → 914 | 1,008 → 917 | 971 → 913 | 30,034 t → 913 |
| Accounts | 1,425 → 879 | 1,512 → 923 | 1,396 → 916 | 30,014 t → 918 |
| Chain Accounts | 566 → 883 | 627 → 897 | 655 → 914 | 30,977 t → 917 |
| Reorder Radar | 959 → 917 | 980 → 919 | 987 → 562 | 12,831 → 617 |
| New Customers | 1,014 → 917 | 1,018 → 919 | 511 → 911 | 1,001 → 917 |
| Retailer map | 913 → 851 | 1,584 → 917 | 785 → 919 | 847 → 920 |
| Distributors | 1,485 → 875 | 31,000 t → 1,172 | 1,309 → 915 | 1,331 → 920 |
| Stock Status | 705 → 893 | 3,307 → 904 | 543 → 888 | 1,001 → 891 |
| DSD map | 274 → 918 | 436 → 981 | 298 → 177 | 314 → 307 |
| Lead gen | 6,299 → 2,349 | 23,373 → 2,602 | 5,201 → 2,873 | 7,886 → 3,244 |
| Finance | 641 → 912 | 820 → 927 | 720 → 914 | 30,262 t → 924 |
| Users | 970 → 921 | 1,000 → 923 | 1,028 → 866 | 3,455 → 1,104 |
| Store list (Locator) | 629 → 866 | 763 → 923 | 657 → 868 | 858 → 915 |
| Needs attention | 1,150 → 909 | 7,412 → 911 | 624 → 926 | 7,740 → 1,860 |
| Data issues | 7,320 → 7,595 | 30,338 t → 10,712 | 7,338 → 7,542 | 18,198 → 7,730 |
| Account detail | 501 → 610 | 30,006 t → 917 | 509 → 862 | 550 → 919 |
| Chain detail | 2,856 → 611 | 18,465 → 1,236 | 2,804 → 923 | 2,918 → 1,175 |
| Location detail | 498 → 866 | 30,993 t → 921 | 275 → 871 | 932 → 921 |
| Distributor detail | 2,492 → 872 | 29,153 t → 918 | 2,463 → 863 | 2,467 → 921 |

Other pages (Ark brain, SKUs, Spins, Promo calendar, Brand, Order tracking, Customer service, Sources) were 0.2 to
0.9 s before and after; see the raw files.

**What this shows**
- The slow outliers are gone: no page hit the 30 s limit (before, 8 did on at least one run), and the p95 of
  Accounts, Distributors, Chain and Distributor detail, Needs attention and Reorder Radar (phone) is now under 1.3 s.
- **Pages that were already fast got slower: about 0.3 to 0.7 s p50 before, about 0.9 s now** (My Accounts, Sales
  overview, Direct, DSD map, Stock Status, the Store list, detail pages). Pages with no data sections (Brand, Spins)
  did not change, so this is likely real, not the method. The probable cause: every data section now reads the shared
  version state before its own cached result, two shared-cache round trips in a row instead of one. Not confirmed yet.
- Data issues is unchanged at about 7.5 s: its data is now cached, but the page itself is about 970 KB of HTML and
  takes that long to draw. Making it smaller is a follow-up.
- First visit to a custom range nobody had opened (Dec 1–23, Nov 15–Dec 23 on each channel): 0.6 to 0.9 s to the first
  screen. Before, first visits to new filters took 1.5 to 11 s (30 s for KEHE quarter).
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
