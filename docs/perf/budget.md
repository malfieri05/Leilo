# Performance budget

Targets for every page. Measured on the live site, signed in, with `npm run perf:live` (full page, every streamed
section) or the in-browser method in `baseline.md` (first screen ready). Report p50 and p95.

| What | Budget | Where we are (see after.md) |
|---|---|---|
| Cached visit, first screen ready | under 1 s at p95 | before: met by most pages; outliers were Accounts 1.4 s, Distributors 1.5 s, chain/distributor detail 2.5 to 2.9 s, Data issues 7.3 s. Those are now cached; after-deploy timing still to be measured |
| First visit after a sync (views the refresh loads) | under 2.5 s | expected by design (pages keep the previous numbers until the refresh has loaded the new ones); to be measured after the deploy |
| First visit to a view nobody opened since the sync (custom ranges, single partners, filters) | under 2.5 s | **not met**: 2 to 11 s for custom ranges. Needs the summary tables in the Phase 4 follow-up |
| Data sent per page (HTML + streamed data, compressed) | under 500 KB | met: largest are Retailer map (175 KB) and Stock Status (78 KB) |
| JavaScript per page (compressed) | no growth without a reason | 300 to 490 KB today; Speed Insights added 2 KB |
| Database queries on a cached page visit | 0 for shared numbers | met for the sales, channel, list and report pages (sign-in check, sync badge and Active Distributor counts are cached; the version state is re-read in the background about every 30 s). Not met where a page shows something private or live: My Accounts (the person's rep grant and the owner list) and detail pages (activity feed, contacts) still query each visit |
| HubSpot calls during a page load | 0 | met: owners and call outcomes are read from `hubspot_reference` |

## Rules that keep it

See "Speed rules for new features" in `CLAUDE.md`. In short: cache every page's data keyed by data version, add
most-used views to the refresh list, never call HubSpot live, lazy-load maps, and time a page before pushing it.

## Checking

After each deploy: `ARK_PERF_COOKIE="..." npm run perf:live`. It saves `docs/perf/live-<time>.md`. It reports only;
it does not block a deploy. Compare it with the table above and with `after.md`.
