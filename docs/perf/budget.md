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

## Targets set Dec 26, 2026 (speed round 2)

Measured on the live site with `scripts/perf-live-browser.js` (see `README.md`), signed in, p50 and p95. Web vitals as
Lighthouse and the browser report them, phone and desktop.

| What | Target |
|---|---|
| Cached visit, whole page | under 0.6 s |
| First visit after a sync, to a page the refresh job loads | under 2 s |
| First visit to a new custom range (Sales, Direct, DSD, KEHE) | under 2.5 s |
| Largest Contentful Paint (LCP) | under 2.5 s |
| Interaction to Next Paint (INP) | under 200 ms |
| Cumulative Layout Shift (CLS) | under 0.1 |

Known misses, Dec 26 (before the round's deploy; `after.md` has the round's results):

- **New custom range, Sales overview**: 11 s live before. About 3.4 s on the 1 CU test branch after the round, so likely
  still over 2.5 s live. The rest of the gap needs saved per-line facts: `daily-totals-proposal.md`.
- **Retailer Map**: 2.2 s cached (514 KB of store data drawn as separate pins), phone INP 2.7 s. Needs fewer fields per
  store and canvas or batched pins (audit fix 12). Not a simple fix.
- **Stock Status**: about 0.5 s cached, 2.1 MB page. Needs `ScrollRows` and a smaller payload (audit fix 18).
- **Chain and distributor detail pages** on a first visit (0.6 to 14 s): not preloaded; see after.md.
- **Phone LCP on Sales pages** (Lighthouse slow 4G, 6.0 s in the audit): mostly the JavaScript download; this round
  removed the database driver, Node's crypto library and the sign-out library from every page.

## Rules that keep it

See "Speed rules for new features" in `CLAUDE.md`. In short: cache every page's data keyed by data version, add
most-used views to the refresh list, never call HubSpot live, lazy-load maps, and time a page before pushing it.

## Checking

After each deploy: `ARK_PERF_COOKIE="..." npm run perf:live`. It saves `docs/perf/live-<time>.md`. It reports only;
it does not block a deploy. Compare it with the table above and with `after.md`.
