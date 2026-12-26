# Speed audit, Dec 26, 2026

Read-only. No app code changed. Measured on `next build` plus `next start` on Weston's PC, against the Neon branch
`agent2-work` (a copy of production from Dec 26, 04:45 UTC, 1 CU). Every page was timed on commit `44f3f89`. `/sales`,
`/goals`, `/lead-gen`, `/customer-service` and the warm-up were timed again on `b08e6d0`, the latest at the time.

## What makes the slow visits slow

1. **The database is short of processor time, not indexes.** A cold Sales page starts up to 39 queries at once on one
   processor, so they wait for each other. Page time is close to the sum of the query times. Running more in parallel
   would gain little. Doing less work per query is what helps.
2. **The same heavy step repeats.** Nine of the 45 Sales queries each match about 112,000 order lines to the SKU
   crosswalk with a text rule. That match can be saved once per sync.
3. **Two queries use a bad plan.** The follow-up query (4.7 s) and the Direct cohort query (2.1 s) each compare about
   16 million row pairs. Both have a small rewrite that returned the same rows in my test.
4. **Customer Service and Lead Gen are slow on every visit**, 2 to 3.7 s, because nothing on them is cached.
5. **Every deploy empties the cache.** The refresh starts within 2 minutes and then takes about 135 s.

Once a page is warm, the server is fast: most pages finish in under 150 ms.

## Every page

Cold = empty cache, two runs, each with a new server. Warm = next visits, lowest to highest. Times are in ms, from the request to
the last byte, on the server side. First byte came in 7 to 17 ms everywhere, because the page frame is sent first.
"Sent" is the page itself, uncompressed / compressed. JS is compressed. "Steps" is how many rounds of queries wait for
an earlier round. "At once" is the most queries running together.

| Page | Cold | Warm | Sent KB | JS KB | Queries / steps / at once | Main cause of the cold time |
|---|---:|---:|---:|---:|---|---|
| Sales overview (YTD) | 13,568 / 11,216 | 67-91 | 806 / 110 | 514 | 45 / 4-5 / 39 | Velocity query 3.4 s, crosswalk match in 9 queries, 7 repeats |
| Direct | 5,089 / 5,185 | 47-66 | 560 / 75 | 514 | 29 / 4 / 26 | Cohort query 2.1 s |
| DSD | 3,364 / 3,318 | 58-81 | 767 / 110 | 514 | 35 / 4-5 / 30 | Velocity, plus address lookups during the page load |
| KEHE | 4,644 / 4,555 | 46-63 | 582 / 83 | 514 | 39 / 5 / 33 | Velocity 0.9 s, KEHE PO query 0.6 s |
| UNFI | 525 / 513 | 35-45 | 240 / 29 | 514 | 31 / 2 / 28 | Nothing heavy |
| My Accounts | 6,191 / 5,821 | 120-191 | 277 / 36 | 493 | 16 / 2 / 13 | Crosswalk match, 7 MB read from the database |
| Accounts | 1,152 / 1,078 | 28-44 | 264 / 29 | 489 | 1 / 1 / 1 | One directory query |
| Accounts, Locations view | 1,003 / 1,036 | 39-46 | 263 / 29 | 489 | 1 / 1 / 1 | One directory query |
| Chain Accounts | 613 / 473 | 43-51 | 401 / 39 | 449 | 3 / 1 / 3 | Not in the warm-up |
| Reorder Radar | 1,181 / 1,418 | 37-49 | 225 / 28 | 489 | 3 / 1 / 3 | One snapshot query |
| New Customers | 1,887 / 1,981 | 27-44 | 158 / 24 | 468 | 5 / 2 / 3 | Crosswalk match |
| POD Gaps | 2,502 / 2,637 | 136-178 | 608 / 44 | 491 | 6 / 1 / 6 | Crosswalk match, 1.5 s |
| Retailer Map | 1,556 / 1,567 | 107-151 | 3,446 / 505 | 456 | 3 / 1 / 3 | Size of the page. The browser is the slow part |
| Distributors | 2,648 / 3,010 | 26-44 | 262 / 32 | 489 | 7 / 2 / 6 | Velocity 2.0 s |
| Stock Status | 3,021 / 3,146 | 178-233 | 2,111 / 201 | 416 | 39 / 4-5 / 31 | Not in the warm-up. 2.1 MB page |
| DSD Map | 1,820 / 1,763 | 18-28 | 108 / 22 | 450 | 4 / 2 / 2 | About 0.9 s of address lookups, one after another |
| Lead Gen | 3,618 / 3,237 | 2,092-3,395 | 853 / 68 | 497 | 23 / 6 / 12 | Never cached. HeyReach and address calls every visit |
| Customer Service | 3,833 / 3,087 | 2,964-3,751 | 123 / 22 | 392 | 6 / 1 / 6 | Loads all 10,663 DTC tickets only to read a tab name |
| Customer Service, DTC tab | 3,176 / 3,802 | 3,121-3,357 | **14,928 / 3,521** | 392 | 6 / 1 / 6 | Sends every ticket's full text to the browser |
| Goals | 4,828 / 3,700 | 125-201 | 592 / 59 | 407 | 29 / 3 / 27 | 11.4 MB read from the database |
| Finance | 470 / 468 | 313-409 | 169 / 34 | 487 | 2 / 1 / 2 | Never cached |
| SPINS | 390 / 358 | 220-350 | 162 / 20 | 390 | 7 / 3 / 3 | Never cached |
| Store List (Locator) | 575 / 1,623 | 410-1,024 | 483 / 43 | 390 | 3 / 2 / 2 | Never cached |
| Order Tracking | 182 / 137 | 91-145 | 248 / 26 | 389 | 4 / 1 / 4 | Fine |
| Promo Calendar | 129 / 139 | 66-154 | 353 / 24 | 390 | 2 / 1 / 2 | Fine |
| SKU Info | 80 / 68 | 64-95 | 81 / 14 | 391 | 1 / 1 / 1 | Fine |
| Data Sources | 79 / 81 | 61-96 | 117 / 17 | 392 | 1 / 1 / 1 | Fine |
| Users | 145 / 191 | 109-158 | 78 / 13 | 450 | 4 / 2 / 3 | Fine |
| Product Fit | 2,393 / 2,684 | 127-177 | 160 / 19 | 451 | 6 / 3 / 3 | Shares the POD Gaps query |
| Greenspoon, ARK Brain, Sales Assets | 17-29 | 11-29 | 53-67 / 10-11 | 389 | 0 | Fine |
| Needs Attention | 9,228 / 9,572 | 16-26 | 68 / 11 | 393 | 24 / 5-6 / 14 | Follow-up query 4.7 s. Last in the warm-up |
| Data Issues | 10,030 / 8,749 | 64-111 | 1,076 / 119 | 449 | 24 / 5-6 / 14 | Same queries as Needs Attention |
| One account (Kava Roots) | 4,457 / 4,274 | 247-369 | 201 / 28 | 488 | 29 / 12 / 10 | 12 rounds of queries, POD gaps query |
| One chain (Sprouts) | 5,881 / 6,295 | 330-538 | 494 / 66 | 488 | 29 / 12 / 8 | Same, with 520 child locations |
| One location (Kava Roots) | 4,613 / 4,354 | 193-255 | 186 / 26 | 488 | 29 / 9 / 12 | Same |
| One distributor (KeHE) | 4,203 / 4,287 | 244-361 | 475 / 90 | 497 | 24 / 8 / 7 | Velocity 2.0 s, 8 rounds |

Rechecked on `b08e6d0`: Sales overview 11,493 / 11,365 cold, Goals 3,517 / 3,341, Lead Gen 2,918 / 2,954 cold and
1,960 to 2,269 warm, Customer Service 2,649 / 2,708 cold and 2,416 to 2,770 warm.

### Other date ranges, cold

| Page | Cold ms | Queries |
|---|---:|---:|
| Sales overview, MTD | 7,142 / 7,662 | 45 |
| Sales overview, QTD | 8,265 / 8,239 | 45 |
| Sales overview, All time | 14,817 / 14,648 | 45 |
| Sales overview, California | 4,896 / 4,928 | 45 |
| Sales overview, custom (Sep 4 to Dec 21) | 8,647 / 8,678 | 45 |
| Direct, custom | 4,329 / 4,202 | 29 |
| DSD, custom | 2,790 / 2,733 | 35 |
| KEHE, custom | 3,726 / 3,950 | 39 |
| UNFI, custom | 473 / 576 | 31 |
| DSD, one partner (Alabev) | 2,610 / 2,434 | 35 |

A custom range is always cold the first time, because the warm-up cannot know the dates.

### Server or browser

On a desktop, a warm page shows its largest item in 40 to 670 ms. Most take under 200 ms. On a cold page nearly all of the wait is
the server. With a phone's speed (processor slowed 4 times), the browser is the slow part on these warm pages:

| Page | Time the browser is blocked, slow phone | Why |
|---|---:|---|
| Retailer Map | 2.5 s | 3.4 MB of stores drawn at once |
| Stock Status | 0.40 s | 10,452 elements on the page |
| Goals | 0.25 s | Large tables |
| Sales overview | 0.15 s | Charts |
| UNFI | 0.01 s | |

Data Issues has 13,595 elements.

## Fixes, ranked

Ranked by time saved against effort and risk. S is hours, M is about a day, L is several days of a developer's work.
"Same result" means I ran the old and the new query on my branch and the rows matched. Run the number snapshot for
every one of these anyway.

| # | Fix | File and query | Saves | Effort | Risk |
|---:|---|---|---|---|---|
| 1 | Customer Service: read only the two tab names for the tabs. Today `PipelineChrome` loads every DTC ticket (10,663, with full text) just to show the name of that tab. Then load ticket text only for the open ticket, search in the database, and cache the list | `src/app/(dashboard)/customer-service/page.tsx`, `PipelineChrome`, and `loadCustomerServiceBoard` in `src/lib/sources/customer-service-overview.ts:51` | About 2.5 s on every visit and most of 12.4 MB of database traffic. The DTC tab also sends 14.9 MB to the browser today | S for the tab names, M for the rest | Low |
| 2 | Read the industry lookup straight from `hubspot_company_lookup`. The second half of the query only matters when that table is empty | `src/lib/sources/direct-model.ts:48`, `hubspotIndustryCte`. Hits `loadFollowUps` in `src/lib/data-issues/follow-up.ts:36` | Follow-up query 2,952 to 777 ms, same result. Other queries 5 to 17% faster | S | Low. A sync must fill the table before pages load |
| 3 | Rewrite the Direct cohort query to use one pass with a window function | `src/lib/charts/load.ts:207`, `loadCohorts` | 1,164 to 111 ms, same result (2.1 s to 0.1 s on a first run) | S | Low |
| 4 | Cache Lead Gen's database lists. Load HeyReach in its own section so it does not hold the page. Save the addresses it looks up | `src/lib/sources/leads-overview.ts:84-145` and the calls it makes to HeyReach, Census and OpenStreetMap | About 2 s on every visit | M | Low. HeyReach numbers would be a few minutes old |
| 5 | Keep Node's crypto library out of the browser | `src/lib/sources/fields.ts` (`stableId`) and `src/lib/goals/seed.ts`. Move `stableId` into its own server file | 131 KB of JS on every page, a third of the shared part. Confirmed in a test build | S | Low |
| 6 | Keep the database driver and table definitions out of the browser | `src/lib/sources/account-status.ts` and `src/lib/dsd-territory-map.ts` both import `src/lib/db.ts`. Split the plain helpers out. Add `import "server-only"` to `db.ts` | About 43 KB more on about 27 pages. Sales pages go 514 to 340 KB with fix 5. Also a privacy fix, see below | S | Low |
| 7 | Save the cleaned line name on each order line, or save the whole crosswalk match once per sync | `podLineSql` (`src/lib/directory/sku-pods.ts:75`), used by `queryVelocity`, `loadPodPoints`, `loadChannelPods`, `topAccounts`, `topAccountLeaders`, `queryPodGaps` | Column only: Sales queries 11.1 to 9.7 s, My Accounts 5.0 to 3.2, KEHE 3.8 to 2.6, DSD 2.9 to 1.8. Whole match saved: velocity query 3,083 to 1,438 ms, same result | M | Medium. New column or table (112,198 rows, 18 MB). It must be rebuilt when the crosswalk changes |
| 8 | Put more in the warm-up and reorder it | `src/lib/sales-warm.ts:67-116`. See "Warm-up" | Needs Attention and Data Issues 9 s, Stock Status 3 s, first detail page 0.6 to 2.6 s | S | Low. There are 119 s spare |
| 9 | Start the warm-up as soon as a deploy goes live, not at the next 2-minute check | `src/app/api/cron/warm-sales/route.ts`, called by a Vercel deploy webhook | Up to 2 min less of cold pages per deploy | S | Low. You must add the webhook, if your Vercel plan has them |
| 10 | Split Sales queries that ignore the dates into their own cached functions, and run repeats once | `loadSalesOverviewHero`, `loadSalesOverviewTrends`, `loadSalesOverviewBelow` in `src/lib/sources/sales-overview.ts`, and the Direct, DSD and KEHE versions | Custom range, query time: Sales 2.4 s plus 0.45 s of repeats, Direct 3.4 s (2.1 s of it is fix 3), KEHE 1.6 s, DSD 0.6 s | M | Medium. Many functions to move |
| 11 | Load the sign-out library when the profile menu opens | `src/components/profile-menu.tsx`, `src/lib/auth/client.ts` | About 77 KB of JS on every page | S | Low. Test sign-out |
| 12 | Send fewer details per store to the Retailer Map, and draw pins in batches or on a canvas | `src/lib/retailer-map-load.ts`, `src/components/store-map.tsx` | 2.5 s of frozen screen on a phone, 2.7 s per filter click | M | Low |
| 13 | Give the Sales loading boxes the height of the real sections | `ResultsPlaceholder` in `src/app/(dashboard)/sales/sales-page.tsx`, `BandPlaceholder` in `src/components/sales-channel-body.tsx` | Page jump of up to 0.47 on Sales, 0.08 on UNFI | S | Low |
| 14 | Load account activity in one or two rounds, not five | `src/lib/activity/subject.ts:34-70`, `src/components/activity/activity-panel.tsx:69-82` | About 0.2 s on every account, chain and distributor visit | S | Low |
| 15 | Move address lookups out of page loads and into the sync | `src/lib/dsd-territory-map.ts:262-309`. It also updates `accounts` while a page loads | About 0.9 s on DSD Map and DSD | M | Low |
| 16 | Replace the 88 KB PNG logo with a small WebP, loaded first | `SidebarLogo` in `src/components/dashboard-shell.tsx:28`, `public/LeiloW2.png` | It is the largest item on desktop Sales pages. Up to about 0.5 s of their first draw | S | None |
| 17 | Keep finished numbers across deploys by saving them in the database | New table read by the `"use cache: remote"` loaders | All cold time after a deploy | L | High. A code change could show results in an old shape or from old rules. Do this last, if at all |
| 18 | Draw Stock Status and Data Issues tables with `ScrollRows` | Their table components | Up to 0.4 s of blocking on a phone | M | Low |
| 19 | Add one index for the shared-address check | `src/lib/data-issues/detect.ts:134`. SQL under "Indexes" | 735 to 296 ms on one Data Issues query | S | None |
| 20 | Send the schema statements in batches | `applySchema` in `src/lib/db.ts`, about 177 statements one by one | About 7 s on the first request after a table change | S | Low |
| 21 | Cache Finance, SPINS and Store List | `src/lib/sources/finance-grocery.ts`, `spins-overview.ts`, `src/lib/store-locations.ts` | 0.3 to 0.9 s per visit | S | Low |
| 22 | Serve the map outlines from the site, not GitHub | `src/lib/geo/geojson.ts:5-6` | Removes a dependency on another site for Sales and map pages | S | None |
| 23 | Stop rebuilding `account_channel_rollups` | `rebuildChannelRollups` in `src/lib/sources/rebuild-read-models.ts` | 9,485 rows rewritten each sync that nothing reads | S | Low |

I also ran fix 7's column together with the best settings per query (fixes 2 and 3, more sort memory, and nested loops off
only where that helps). Total query time: Sales 11.1 to 7.5 s, All time 14.4 to 9.3 s, Data Issues 8.4 to 4.3 s, My Accounts
5.0 to 2.9 s, Direct custom 3.9 to 2.5 s.

**Privacy.** Because of fix 6's cause, a JavaScript file the site sends to browsers contains the database table
definitions and the 2027 goal names, targets and notes. Those files are not behind the login, so anyone with the file's
address could read it. It holds no passwords, keys or customer data. I would do fixes 5 and 6 first for this reason.

## What only you can do

1. **Confirm the Vercel region.** Project settings, Functions, Region. It should say Washington, D.C. (iad1), next to the
   database. The code sets no region, and iad1 is Vercel's [default](https://vercel.com/docs/functions/configuring-functions/region).
2. **Decide on database size.** Neon, production compute. It now runs between 0.25 and 1 CU. A maximum of 2 CU gives the
   warm-up and cold pages a second processor. You pay the higher rate only while it is in use. I did not test 2 CU.
3. **Send agent 1 the page views from Speed Insights** (last 7 days, by route). ARK does not store page views, so the
   warm-up order below is my judgment until those are checked.
4. **Add the deploy webhook in Vercel**, if you approve fix 9.
5. **Decide what to delete** from the old code list below.

## Queries

### Sales overview, custom range

45 queries, 38 of them different. Together they take 9.8 s of query time when each runs alone. The full lists for Sales,
the other channel pages and the slow pages are in the [appendix](#appendix-every-query-on-the-slow-pages).

- **Run more than once:** `methodTotals` (2), `queryCustomerTypes` (3), `everLanded` (2), `hubspotActiveDistributorBreakdown`
  (2), `channelRevenue` (2), last sync time (2). On the channel pages, `loadChannelPods` runs its two queries twice, once for the
  tiles and once for the rest. Repeats cost about 0.45 s on Sales, 0.2 to 0.4 on Direct, 0.3 to 0.6 on KEHE, 0.1 to 0.4 on DSD
  and nothing on UNFI.
- **Do not depend on the dates:** 2.4 of 9.8 s on Sales, 3.4 of 5.5 on Direct, 1.6 of 4.3 on KEHE, 0.6 of 2.4 on DSD. The
  biggest are `loadCohorts`, `channelCustomerTypeMonths`, `queryKehePos`, `retailerPresenceCounts`, `skuBuckets`,
  `healthSnapshot` and `trackedTypeRows`. They could be reused for every range.
- **Mostly the same work for every range:** `queryVelocity` takes 3.4 s for MTD, QTD, YTD, All time and custom alike. It
  works out the POD history of every location first, then cuts it by date. That history is what fix 7 saves.
- **Could run in parallel:** very little is left. 39 of the 45 already run together. The rounds that remain are the
  organization ID and SKU list first, then the top account lists and their run rates.

### Pages that wait in line

| Page | What waits |
|---|---|
| Account, chain, location | Product fit settings, then the account (2.1 s), then roll-ups, then SKU lists. Then activity: accounts, chain, orders, activities, summary. The activity part repeats on warm visits, about 0.3 s |
| Lead Gen | A write to `lead_competitors`, then the SKU list, then 12 queries together, then DSD partner stats, then 3 Census and 9 OpenStreetMap lookups. HeyReach: 4 calls in 3 rounds, about 1.4 s |
| Needs Attention | The activity query starts only after about 8 s of other queries |

### The 20 slowest

`EXPLAIN ANALYZE`, each run alone on an idle database.

| # | ms | Query | Page | What takes the time |
|---:|---:|---|---|---|
| 1 | 4,731 | `loadFollowUps`, `data-issues/follow-up.ts:36` | Needs Attention, Data Issues | 16.0 million pairs compared on the industry lookup |
| 2-6 | 3,386 to 3,433 | `queryVelocity`, `pods/velocity.ts:85` | Sales: MTD, YTD, custom, All, QTD | Crosswalk match, read twice, spills about 100 MB to disk |
| 7-8 | 2,104, 2,102 | `loadCohorts`, `charts/load.ts:207` | Direct: custom, YTD | 16.8 million pairs compared |
| 9 | 2,051 | `queryVelocity` | Data Issues, Needs Attention | Crosswalk match |
| 10 | 1,972 | `queryVelocity` | Distributors, one distributor | Crosswalk match |
| 11 | 1,632 | `loadPodPoints`, `charts/load.ts:138` | Sales, All time | Crosswalk match, 1.3 s of it |
| 12 | 1,522 | `channelCustomerTypeMonths`, `sources/channel-trends.ts:357` | Sales, All time | Counts all orders again for each month |
| 13 | 1,512 | `queryPodGaps`, `pod-gaps/load.ts:82` | POD Gaps, account pages | Crosswalk match |
| 14 | 1,483 | `topAccountLeaders`, `sources/channel-trends.ts:537` | Sales, All time | Crosswalk match |
| 15-18 | 1,449 to 1,465 | `loadPodPoints` | Sales: QTD, MTD, custom, YTD | Crosswalk match |
| 19 | 1,416 | `topAccounts`, `sources/channel-trends.ts:477` | Sales, All time | Crosswalk match |
| 20 | 1,317 | `loadCohorts` | Sales, California | 10.3 million pairs compared |

### Indexes

**There is no important missing index.** I tested these on my branch and then removed them:

| Index | Result |
|---|---|
| `order_lines`, covering the columns pages read | No real change |
| `orders (organization_id, source, ship_date)`, covering | No real change |
| `orders (account_id, ship_date)`, covering | No real change |
| `accounts`, start of the street address | 735 to 296 ms on one Data Issues query. Worth adding |

```sql
CREATE INDEX accounts_street_start_idx ON accounts
  (organization_id, NULLIF(lower(substring(btrim(address) FROM '^\s*(\d+\s+[A-Za-z0-9]+)')), ''));
```

Most heavy queries read nearly every order line, so an index cannot skip much. Giving sorts more memory (64 MB, now 4 MB)
saved 3 to 5%. Turning nested loops off for the whole database helped some queries and slowed others, so do not do that.

## Warm-up

Three full runs of `sales-warm.ts`: 136.3, 135.0 and 135.0 s. All 45 views loaded, none failed and none were left out.
**It finishes about 119 s before the 255 s cutoff** on 1 CU. Production starts from 0.25 CU, so it may take longer there.
New numbers are published to pages at about 53 s. The rest loads after that.

| Views, in today's order | Seconds |
|---|---:|
| YTD: Sales 11.9, Direct 5.1, DSD 3.5, KEHE 4.1, UNFI 0.5 | 25.1 |
| Reorder Radar 1.0, New Customers 1.7, My Accounts 2.6, distributor velocity 1.9, search 1.4 | 8.6 |
| MTD: Sales 7.1, Direct 3.7, DSD 1.4, KEHE 2.4, UNFI 0.4, My Accounts 2.5 | 17.5 |
| Accounts 0.9, Locations 0.9, Distributors 0.9. **Published here** | 2.7 |
| Goals 2.6, POD Gaps 2.0, weeks of supply 1.2, Retailer Map 0.0 | 5.8 |
| QTD, five pages | 17.3 |
| All time, five pages | 31.1 |
| California 11, Southeast 9 | 20 |
| Data Issues, last, done at 135 s | 8.3 |

**Not included, still slow after a full warm-up:** Stock Status 2.0 s, Chain Accounts 0.5 s, account 0.7 s, chain 2.6 s,
location 0.6 s, distributor 2.2 s, one DSD partner 1.1 s, every custom range (Sales 8.7 s), and the uncached pages.

**Suggested order.** Check it against Speed Insights page views first.

1. YTD: Sales, My Accounts, Direct, DSD, KEHE, UNFI.
2. Accounts, Locations, Reorder Radar, New Customers, Distributors, search. Publish here, at about 36 s, not 53 s.
3. Goals, POD Gaps, Needs Attention and Data Issues, Stock Status, Chain Accounts, Retailer Map.
4. MTD, then the KeHE and UNFI distributor pages and the 10 largest accounts.
5. QTD, then All time, then California and Southeast.

Publishing before MTD means MTD pages are cold for a short time after each sync. Moving Data Issues up makes it ready about a
minute earlier. The additions should fit in the spare time, but time them.

## UNFI

**UNFI is not slower.** In every test here it is the fastest channel page: 0.5 s cold against 3.3 to 5.2 s for Direct, DSD and
KEHE, 35 to 45 ms warm, and the best phone score of the five.

| Channel page | Lighthouse phone, 2 runs | Largest item, phone | Page jump, desktop |
|---|---|---:|---|
| Sales | 72, 72 | 6.5 s | 0 to 0.47 |
| Direct | 75, 75 | 5.7 s | 0 |
| DSD | 73, 72 | 5.9 s | 0 |
| KEHE | 74, 75 | 5.7 s | 0 |
| UNFI | 78, 77 | 5.4 s | 0.08 in 3 of 4 runs |

Two things probably explain the low real-user score. I cannot confirm either from here.

- **Few visits.** With few UNFI visits, one slow one moves the score a lot.
- **The page jumps.** UNFI jumped by 0.08 in 3 of 4 desktop runs. Google's limit for "good" is 0.1. The whole page
  frame moves as the loading boxes are swapped for the real sections. The boxes are shorter than those sections, which is
  the likely cause. Fix 13 covers it.

Agent 1 can check UNFI's visit count and its page-jump score (CLS) in Speed Insights.

## Lighthouse

Five slowest pages, local production build, warm. Phone uses Lighthouse's slow 4G and slow processor, so its times are
harsher than most real visits. INP is the slowest of up to 7 real clicks per page in a separate run, with the
processor slowed 4 times for the phone.

| Page | Score phone / desktop | LCP phone / desktop | Blocking phone / desktop | CLS phone / desktop | INP phone / desktop |
|---|---|---|---|---|---|
| Sales overview | 74 / 77 | 6.0 / 1.2 s | 204 / 0 ms | 0 / **0.47** | 48 / 32 ms |
| Data Issues | 77 / 97 | 5.3 / 1.2 s | 180 / 0 ms | 0 / 0 | 40 / 32 ms |
| Needs Attention | 83 / 99 | 4.6 / 0.9 s | 74 / 0 ms | 0 / 0 | 32 / 32 ms |
| One chain (Sprouts) | 77 / 98 | 5.6 / 1.1 s | 152 / 0 ms | 0 / 0 | 48 / 56 ms |
| Customer Service | 78 / 98 | 5.9 / 1.2 s | 94 / 0 ms | 0.04 / 0 | 40 / 56 ms |
| Lead Gen (extra) | 67 / 98 | 5.9 / 1.1 s | 199 / 0 ms | 0.17 / 0.01 | 56 / 32 ms |
| **Retailer Map (extra)** | **43 / 66** | **12.2 / 2.5 s** | **1,049 / 429 ms** | 0 / 0 | **2,720 / 416 ms** |
| Stock Status (extra) | 74 / 98 | 6.1 / 1.2 s | 113 / 0 ms | 0 / 0 | 48 / 32 ms |

Sales jumped by 0.47 in 2 of 5 desktop runs and not at all in the other three, so real users may see it sometimes.

Cold phone scores: Sales 61, Data Issues 70, Needs Attention 75, chain 71, Customer Service 78, Lead Gen 68, Retailer
Map 41, Stock Status 65, UNFI 71 (page jump 0.13).

Retailer Map's slow click is the "180D (Find Us)" filter. Clicks on every other page are fast. Lighthouse counts about 200
to 250 KB of unused JavaScript on every page.

## JavaScript

Compressed sizes. Almost every page loads the same 386 KB first.

| Library | KB | Where | Verdict |
|---|---:|---|---|
| Node crypto for browsers | 124 | Every page | **Remove.** Used only to make short IDs on the server. Fix 5 |
| React DOM | 70 | Every page | Needed |
| Database driver, table definitions, goal seed | 57 | About 27 pages | **Remove.** Fix 6 |
| Sign-in client (better-auth and zod) | 77 | Every page | Load when the profile menu opens. Fix 11 |
| Next.js | 35 | Every page | Needed |
| Leaflet (maps) | 42 | Map pages | Already loads only when needed |
| Mermaid (diagrams) | 141 and up | `/reference/business-structure` only | Already loads only when needed. Nothing links to the page |
| xlsx (spreadsheets) | 139 | Exports | Already loads only when needed |
| jsPDF and html2canvas | 133 and 67 | PDF exports | Already loads only when needed |
| AI chat | 58 | Ask panel | Already loads only when needed |

I built a scratch copy with fixes 5 and 6 to check:

| | Now | After 5 and 6 |
|---|---:|---:|
| Shared by nearly all pages | 386 KB | 255 KB |
| Sales pages | 514 KB | 340 KB |
| Lead Gen | 497 KB | 323 KB |
| One distributor | 497 KB | 322 KB |

Fix 11 should take off about 77 KB more. I did not build that one.

## Old code

LIVE means pages use it. UNUSED means it runs or can run, but no page needs the result. DEAD means nothing can reach it.
The [Dec 24 audit](../audits/old-data-audit.md) has more detail on what depends on each item.

### Scheduled jobs (`vercel.json`)

| Job | Runs | Time each run | Status |
|---|---|---|---|
| `hubspot` | 4 times a day | 14 s on average since Dec 22, 75 s at most | LIVE |
| `hubspot-activity` | 4 times a day | Not timed, it is not in the sync log | LIVE |
| `kehe-stock` (Google Drive) | Daily, 17:30 UTC | 1 to 2 s | LIVE. KEHE stock is not in HubSpot |
| `warm-sales` | Every 2 minutes, 720 times a day | 2 small queries, about 0.1 s. About 135 s after a sync or deploy | LIVE |

No scheduled job is left over from the old sources.

### Syncs that run only from a button on Data Sources

All last ran on Dec 20, 2026.

| Sync | Last run took | Status |
|---|---:|---|
| Shopify | 664 s | UNUSED for sales. Order Tracking, Finance and Lead Gen still show its Dec 20 copies |
| Google Sheets: LTL, store list, promos, SKUs | 10 s | LIVE data, updated by hand |
| SPINS files | 12 to 26 s per file | LIVE data, updated by hand |
| ARK Brain document | 4 s | LIVE, by hand |
| ZoomInfo | 2 s | LIVE in the Lead Gen preview only |
| ShipStation | Never synced | UNUSED |
| KEHE, UNFI, DSD and Encompass sales file uploads | Never used here | UNUSED. An upload would create orders outside HubSpot |
| DSD Google Drive import (`syncDsdFromDrive`, `connectors/dsd-drive.ts`, `dsd/dsd-connection.ts`) | Cannot run | DEAD |
| KEHE sales sheet (`pullKeheSalesFromGoogleSheet` in `connectors/kehe-google-sheets.ts`) | Cannot run | DEAD |

### API routes

| Route | Status |
|---|---|
| Sign-in, chat, data issues, the 4 job routes | LIVE |
| `webhooks/heyreach`, `webhooks/symbo` | UNUSED. They have never received an event. Lead Gen reads the empty tables |

### Tables

| Table | Status | Note |
|---|---|---|
| `lead_scrape_runs`, `hubspot_industry_lookup` | DEAD | Empty, nothing reads them |
| `hubspot_sync_state` | DEAD in practice | Old fallback, one row |
| `account_channel_rollups` | UNUSED | Rebuilt every sync, 4 times a day. Nothing reads it |
| `heyreach_webhook_events`, `symbo_webhook_events` | UNUSED | Empty |
| `raw_payloads` | Partly live | 100 MB. 65 MB is Shopify order copies |
| Shopify rows in `orders` (15,621) and `accounts` (3,232) | Partly live | Scans of all orders pass over them. That is about 23% of the orders table |

### Pages that still read old rows

| Page | Reads |
|---|---|
| Order Tracking | Shopify sample orders and the LTL sheet, both frozen at Dec 20 |
| Finance, Lead Gen | Accounts from every source, including Shopify copies |
| DSD | `seenPartners` (`src/lib/sources/dsd-overview.ts:501`) looks for `dsd` and `encompass` orders and always finds none |
| Store List, Retailer Map | The store sheet from Dec 20 |
| SPINS, Promo Calendar, SKU Info | Google files, by design |

### Environment variables

| Variable | Status |
|---|---|
| `GOOGLE_SHEET_KEHE_SALES_ID`, `_GID`, `_TAB`, `GOOGLE_DRIVE_DSD_REPORTS_FOLDER_ID` | DEAD |
| `GOOGLE_DRIVE_BRAND_POS_ID`, `_BRAND_ASSETS_ID`, `_BRAND_KIT_ZIP_ID`, `HEYREACH_WEBHOOK_URL` | DEAD, no code reads them |
| `SHOPIFY_*`, `SHIPSTATION_*`, `SPINS_API_*`, `ZOOMINFO_*` | Used only by the button syncs |
| `HEYREACH_WEBHOOK_SECRET`, `SYMBO_*`, and the misspelled `SYMO_WEBHOOK_SECRET` | UNUSED, no events arrive |

### Files and packages

- DEAD files: `src/components/` `direct-revenue-track.tsx`, `revenue-tree-method-card.tsx`, `sales-channel-scope.tsx`,
  `sales-charts.tsx`, `scaffold-page.tsx`, `source-revenue.tsx`. Also `src/lib/dsd/territory-seeds.ts`,
  `src/lib/sources/industry-label.ts`. `sales-charts.tsx` has a test that imports it.
- Packages: all are used. `mermaid` is used by one page that nothing links to.

None of this slows a page much. The time is in the queries above. Deleting old code makes the app simpler, and deleting the
Shopify copies saves about a fifth of the database.

## Settings

| Setting | Finding |
|---|---|
| Regions | Neon is in AWS us-east-1 (Virginia). No Vercel region is set in the code, so the default, iad1, should apply. Not checked in Vercel |
| Connection | Pages use the pooled address over HTTP, one request per query. Table changes use the direct one. Both are right |
| Database size | Production moves between 0.25 and 1 CU and has averaged 0.53 CU since Dec 20 |
| Sleep | Set to sleep after 5 idle minutes. It has not slept since Dec 23, 17:06 UTC, when the 2-minute check was deployed |
| Wake-up | 0.36 to 0.44 s to start. The first query after sleep took 1.25 s against 0.04 s |

**The 2-minute check does keep the database awake.** The comment in `src/app/api/cron/warm-sales/route.ts` says an idle
check does not touch the database, but it runs 2 queries.

- Awake all month at the smallest size: 0.25 CU × 730 hours × [$0.106](https://neon.com/pricing) = about **$19 a month**.
- At the average size since Dec 20: about **$41 a month**. That average includes the first imports, so it should fall.
- I would leave it awake. Without the check it would sleep at night and on weekends, which saves part of the $19. In return, the
  first visitor after a quiet spell waits about 1.2 s more. Correct the comment.

## Limits of this audit

- **Local, not live.** My PC is about 42 ms from the database for each query. Vercel should be much closer. Live cold
  pages depend more on production's 0.25 to 1 CU. Agent 1's live timing will settle this.
- I did not open the Vercel settings, Speed Insights or the production database.
- Query times are single runs on an idle database. The first run of a query can take twice as long.
- The savings are measured query by query. I did not build the fixes into the app, except the JavaScript test.
- INP comes from up to 7 scripted clicks per page (2 on Data Issues, 4 on Needs Attention). It is not real-user data.

## Appendix: every query on the slow pages

"ms" is the query alone, on an idle database. "Runs" over 1 is a repeat. "Dates" says whether the query changes with the date
range, where I checked. Functions were matched to queries by their SQL text, so a shared helper may be named in
place of its caller. File paths start at `src/lib/`.

### Sales overview, custom range

45 queries, 38 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 3,411 | 1 | yes | `queryVelocity` | pods/velocity.ts:85 |
| 1,451 | 1 | yes | `loadPodPoints` | charts/load.ts:138 |
| 424 | 1 | no | `channelCustomerTypeMonths` | sources/channel-trends.ts:357 |
| 376 | 1 | yes | `topAccountLeaders` | sources/channel-trends.ts:537 |
| 323 | 1 | yes | `topAccounts` | sources/channel-trends.ts:477 |
| 248 | 1 | no | `retailerPresenceCounts` | sources/sales-overview-trends.ts:246 |
| 207 | 1 | no | `skuBuckets` | sources/sales-overview-trends.ts:318 |
| 200 | 1 | yes | `loadChannelPods` | sources/channel-pods.ts:70 |
| 186 | 1 | no | `loadReorderAccounts` | sources/sales-overview.ts:1237 |
| 182 | 1 | yes | `loadStates` | charts/load.ts:184 |
| 175 | 1 | no | `loadCohorts` | charts/load.ts:207 |
| 173 | 1 | no | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 172 | 1 | yes | `loadChannelPods` | sources/channel-pods.ts:70 |
| 163 | 1 | no | `healthSnapshot` | sources/channel-trends.ts:205 |
| 156 | 2 | yes | `methodTotals` | sources/sales-overview.ts:572 |
| 154 | 1 | no | `SPELL_CTES` | charts/load.ts:94 |
| 144 | 1 | yes | `tierAccounts` | sources/sales-overview.ts:735 |
| 137 | 1 | yes | `industryMonthlyAverages` | sources/sales-overview.ts:898 |
| 119 | 1 | yes | `tierAccounts` | sources/sales-overview.ts:735 |
| 108 | 1 | yes | `loadAccountDetailGrain` | sources/sales-overview.ts:1116 |
| 107 | 1 | yes | `leaderTotals` | sources/leader-shares.ts:58 |
| 105 | 1 | yes | `accountRootsCte` | sources/account-hierarchy.ts:52 |
| 104 | 1 | no | `leaderRunRates` | sources/leader-shares.ts:214 |
| 68 | 3 | no | `queryCustomerTypes` | sources/account-status.ts:229 |
| 68 | 2 | no | `channelRevenue` | sources/sales-overview-trends.ts:216 |
| 65 | 2 | no | `hubspotActiveDistributorBreakdown` | sources/sales-overview.ts:662 |
| 62 | 1 | yes | `industryRevenueTotals` | sources/sales-overview.ts:875 |
| 61 | 1 | yes | `blankIndustry` | sources/sales-overview.ts:956 |
| 58 | 1 | yes | `blankIndustry` | sources/sales-overview.ts:956 |
| 56 | 1 | no | `accountEnrichmentStats` | sources/accounts.ts:141 |
| 37 | 1 | yes | `industryAccountCounts` | sources/sales-overview.ts:857 |
| 30 | 1 | yes | `accountRootsCte` | sources/account-hierarchy.ts:52 |
| 17 | 1 | yes | `skuBuckets` | sources/sales-overview-trends.ts:318 |
| 7 | 2 | no | `everLanded` | sources/sales-overview.ts:601 |
| 7 | 1 | yes | `unfulfilledPeriodRevenue` | sources/sales-overview.ts:546 |
| 7 | 1 | yes | `hubspotSalesToChannelSql` | sources/hubspot-sales-segment.ts:81 |
| <1 | 1 | no | `loadSkuDisplayMap` | sources/sku-display.ts:8 |
| <1 | 2 | no | `hubspotActiveDistributorBreakdown` | sources/sales-overview.ts:662 |

### Direct, custom range

29 queries, 26 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 2,104 | 1 | no | `loadCohorts` | charts/load.ts:207 |
| 807 | 1 | yes | `queryVelocity` | pods/velocity.ts:85 |
| 483 | 1 | yes | `loadPodPoints` | charts/load.ts:138 |
| 153 | 1 | no | `retailerPresenceCounts` | sources/sales-overview-trends.ts:246 |
| 135 | 1 | no | `activityWindows` | sources/direct-overview.ts:337 |
| 129 | 1 | no | `channelCustomerTypeMonths` | sources/channel-trends.ts:357 |
| 126 | 1 | no | `healthSnapshot` | sources/channel-trends.ts:205 |
| 124 | 1 | no | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 117 | 1 | yes | `salesTotals` | sources/direct-overview.ts:220 |
| 113 | 1 | no | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 112 | 1 | no | `healthSnapshot` | sources/channel-trends.ts:205 |
| 107 | 1 | yes | `leaderTotals` | sources/leader-shares.ts:58 |
| 103 | 1 | no | `SPELL_CTES` | charts/load.ts:94 |
| 90 | 1 | yes | `topAccountLeaders` | sources/channel-trends.ts:537 |
| 90 | 1 | yes | `accountRootsCte` | sources/account-hierarchy.ts:52 |
| 86 | 1 | no | `industryRevenueTrend` | sources/channel-trends.ts:443 |
| 84 | 2 | no | `revenueTrendBuckets` | sources/channel-trends.ts:98 |
| 79 | 1 | yes | `topAccounts` | sources/channel-trends.ts:477 |
| 52 | 1 | no | `leaderRunRates` | sources/leader-shares.ts:214 |
| 47 | 2 | yes | `loadChannelPods` | sources/channel-pods.ts:70 |
| 43 | 2 | yes | `loadChannelPods` | sources/channel-pods.ts:70 |
| 43 | 1 | yes | `loadStates` | charts/load.ts:184 |
| 35 | 1 | yes | `skuCuts` | sources/direct-overview.ts:245 |
| 26 | 1 | yes | `industryTotals` | sources/distributor-through-queries.ts:146 |
| <1 | 1 | no | `loadSkuDisplayMap` | sources/sku-display.ts:8 |
| <1 | 1 | no | `syncTimes` | sources/direct-overview.ts:375 |

### DSD, custom range

35 queries, 33 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 540 | 1 | yes | `queryVelocity` | pods/velocity.ts:85 |
| 335 | 1 | yes | `loadPodPoints` | charts/load.ts:138 |
| 145 | 1 | yes | `topAccountLeaders` | sources/channel-trends.ts:537 |
| 133 | 1 | yes | `topAccounts` | sources/channel-trends.ts:477 |
| 107 | 1 | yes | `leaderTotals` | sources/leader-shares.ts:58 |
| 105 | 1 | no | `retailerPresenceCounts` | sources/sales-overview-trends.ts:246 |
| 81 | 1 | yes | `salesTotals` | sources/direct-overview.ts:220 |
| 70 | 1 | yes | `loadStates` | charts/load.ts:184 |
| 68 | 1 | no | `loadThroughStats` | sources/dsd-partner-stats.ts:44 |
| 67 | 1 | no | `channelCustomerTypeMonths` | sources/channel-trends.ts:357 |
| 64 | 1 | yes | `skuCuts` | sources/direct-overview.ts:245 |
| 54 | 1 | no | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 53 | 1 | no | `retailerPresenceCounts` | sources/sales-overview-trends.ts:246 |
| 51 | 2 | yes | `loadChannelPods` | sources/channel-pods.ts:70 |
| 51 | 1 | yes | `salesTotals` | sources/distributor-through-queries.ts:33 |
| 51 | 1 | no | `salesToTrends` | sources/dsd-overview.ts:354 |
| 46 | 2 | yes | `loadChannelPods` | sources/channel-pods.ts:70 |
| 45 | 1 | no | `healthSnapshot` | sources/channel-trends.ts:205 |
| 45 | 1 | yes | `accountRootsCte` | sources/account-hierarchy.ts:52 |
| 43 | 1 | no | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 34 | 1 | no | `healthSnapshot` | sources/channel-trends.ts:205 |
| 29 | 1 | no | `loadCohorts` | charts/load.ts:207 |
| 24 | 1 | yes | `industryTotals` | sources/distributor-through-queries.ts:146 |
| 20 | 1 | yes | `salesTotals` | sources/dsd-overview.ts:249 |
| 19 | 1 | no | `leaderRunRates` | sources/leader-shares.ts:214 |
| 16 | 1 | no | `listHubspotAccounts` | dsd-territory-map.ts:97 |
| 16 | 1 | no | `SPELL_CTES` | charts/load.ts:94 |
| 7 | 1 | no | `loadToStats` | sources/dsd-partner-stats.ts:89 |
| 6 | 1 | no | `retailerPresenceCounts` | sources/sales-overview-trends.ts:246 |
| 5 | 1 | yes | `dsdThroughTotals` | sources/sales-to-through.ts:182 |
| 1 | 1 | yes | `salesToTotals` | sources/sales-to-through.ts:153 |
| <1 | 1 | no | `hubspotSyncTime` | dsd-territory-map.ts:175 |
| <1 | 1 | no | `seenPartners` | sources/dsd-overview.ts:501 |

### KEHE, custom range

39 queries, 35 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 871 | 1 | yes | `queryVelocity` | pods/velocity.ts:85 |
| 605 | 1 | no | `queryKehePos` | supply/kehe-po-load.ts:15 |
| 529 | 1 | yes | `loadPodPoints` | charts/load.ts:138 |
| 195 | 1 | no | `retailerPresenceCounts` | sources/sales-overview-trends.ts:246 |
| 140 | 2 | yes | `loadChannelPods` | sources/channel-pods.ts:70 |
| 135 | 1 | no | `channelCustomerTypeMonths` | sources/channel-trends.ts:357 |
| 122 | 2 | yes | `loadChannelPods` | sources/channel-pods.ts:70 |
| 122 | 1 | yes | `loadStates` | charts/load.ts:184 |
| 107 | 1 | yes | `leaderTotals` | sources/leader-shares.ts:58 |
| 95 | 1 | yes | `accountRootsCte` | sources/account-hierarchy.ts:52 |
| 85 | 1 | no | `healthSnapshot` | sources/channel-trends.ts:205 |
| 80 | 1 | yes | `salesTotals` | sources/direct-overview.ts:220 |
| 77 | 1 | no | `revenueTrendBuckets` | sources/channel-trends.ts:98 |
| 75 | 1 | no | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 73 | 1 | no | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 73 | 1 | yes | `skuCuts` | sources/distributor-through-queries.ts:90 |
| 73 | 1 | no | `channelRevenue` | sources/sales-overview-trends.ts:216 |
| 66 | 1 | yes | `loadKeheFill` | sources/kehe-fill.ts:25 |
| 56 | 1 | no | `healthSnapshot` | sources/channel-trends.ts:205 |
| 52 | 1 | no | `salesToDcTrends` | sources/sales-to-dc-trends.ts:20 |
| 51 | 1 | no | `leaderRunRates` | sources/leader-shares.ts:214 |
| 49 | 1 | no | `loadCohorts` | charts/load.ts:207 |
| 41 | 1 | no | `SPELL_CTES` | charts/load.ts:94 |
| 40 | 1 | yes | `industryTotals` | sources/distributor-through-queries.ts:146 |
| 39 | 2 | yes | `salesTotals` | sources/distributor-through-queries.ts:33 |
| 36 | 2 | yes | `salesTotals` | sources/distributor-through-queries.ts:33 |
| 34 | 1 | yes | `keheLeaders` | sources/kehe-overview.ts:575 |
| 22 | 1 | no | `shippedWeeks` | supply/dc-supply-load.ts:97 |
| 11 | 1 | yes | `keheLeaders` | sources/kehe-overview.ts:575 |
| 9 | 1 | no | `queryKehePos` | supply/kehe-po-load.ts:15 |
| 1 | 1 | yes | `salesToTotals` | sources/sales-to-through.ts:153 |
| 1 | 1 | no | `queryDcSupply` | supply/dc-supply-load.ts:53 |
| <1 | 1 | no | `hubspotSyncTime` | dsd-territory-map.ts:175 |
| <1 | 1 | no | `loadSkuDisplayMap` | sources/sku-display.ts:8 |
| <1 | 1 | no | `queryDcSupply` | supply/dc-supply-load.ts:53 |

### UNFI, YTD

31 queries, 27 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 107 | 1 | - | `leaderTotals` | sources/leader-shares.ts:58 |
| 82 | 1 | - | `revenueTrendBuckets` | sources/channel-trends.ts:98 |
| 80 | 1 | - | `salesTotals` | sources/direct-overview.ts:220 |
| 64 | 1 | - | `salesToDcTrends` | sources/sales-to-dc-trends.ts:20 |
| 1 | 1 | - | `salesToTotals` | sources/sales-to-through.ts:153 |
| <1 | 1 | - | `hubspotSyncTime` | dsd-territory-map.ts:175 |
| <1 | 1 | - | `SPELL_CTES` | charts/load.ts:94 |
| <1 | 1 | - | `loadCohorts` | charts/load.ts:207 |
| <1 | 1 | - | `healthSnapshot` | sources/channel-trends.ts:205 |
| <1 | 1 | - | `healthSnapshot` | sources/channel-trends.ts:205 |
| <1 | 1 | - | `loadStates` | charts/load.ts:184 |
| <1 | 1 | - | `loadPodPoints` | charts/load.ts:138 |
| <1 | 1 | - | `trackedTypeRows` | sources/channel-trends.ts:257 |
| <1 | 2 | - | `salesTotals` | sources/distributor-through-queries.ts:33 |
| <1 | 1 | - | `trackedTypeRows` | sources/channel-trends.ts:257 |
| <1 | 2 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| <1 | 2 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| <1 | 1 | - | `channelCustomerTypeMonths` | sources/channel-trends.ts:357 |
| <1 | 1 | - | `retailerPresenceCounts` | sources/sales-overview-trends.ts:246 |
| <1 | 1 | - | `channelRevenue` | sources/sales-overview-trends.ts:216 |
| <1 | 1 | - | `industryTotals` | sources/distributor-through-queries.ts:146 |
| <1 | 1 | - | `topAccounts` | sources/channel-trends.ts:477 |
| <1 | 1 | - | `queryVelocity` | pods/velocity.ts:85 |
| <1 | 1 | - | `skuCuts` | sources/distributor-through-queries.ts:90 |
| <1 | 1 | - | `topAccountLeaders` | sources/channel-trends.ts:537 |
| <1 | 2 | - | `salesTotals` | sources/distributor-through-queries.ts:33 |
| <1 | 1 | - | `accountRootsCte` | sources/account-hierarchy.ts:52 |

### Lead Gen

23 queries, 23 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 210 | 1 | - | `assortmentLists` | sources/leads-overview.ts:207 |
| 153 | 1 | - | `assortmentLists` | sources/leads-overview.ts:207 |
| 152 | 1 | - | `assortmentLists` | sources/leads-overview.ts:207 |
| 132 | 1 | - | `cohort` | sources/leads-overview.ts:130 |
| 124 | 1 | - | `cohort` | sources/leads-overview.ts:130 |
| 90 | 1 | - | `cohort` | sources/leads-overview.ts:130 |
| 87 | 1 | - | `cohort` | sources/leads-overview.ts:130 |
| 73 | 1 | - | `cohort` | sources/leads-overview.ts:130 |
| 68 | 1 | - | `loadThroughStats` | sources/dsd-partner-stats.ts:44 |
| 68 | 1 | - | `queryCustomerTypes` | sources/account-status.ts:229 |
| 64 | 1 | - | `cohort` | sources/leads-overview.ts:130 |
| 16 | 1 | - | `listHubspotAccounts` | dsd-territory-map.ts:97 |
| 7 | 1 | - | `loadToStats` | sources/dsd-partner-stats.ts:89 |
| 5 | 1 | - | `listAccounts` | sources/accounts.ts:258 |
| 4 | 1 | - | `where` | sources/accounts.ts:301 |
| <1 | 1 | - | `hubspotSyncTime` | dsd-territory-map.ts:175 |
| <1 | 1 | - | `listLeadReports` | lead-finder/run.ts:182 |
| <1 | 1 | - | `readSources` | lead-finder/run.ts:99 |
| <1 | 1 | - | `seedCompetitors` | sources/leads-overview.ts:383 |
| <1 | 1 | - | `loadSkuDisplayMap` | sources/sku-display.ts:8 |
| <1 | 1 | - | `listCompetitors` | sources/leads-overview.ts:396 |
| <1 | 1 | - | `loadSymboCallCounts` | symbo/call-metrics.ts:31 |
| <1 | 1 | - | `recentReplies` | heyreach/outbound-overview.ts:40 |

### Needs Attention and Data Issues

24 queries, 24 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 4,731 | 1 | - | `loadFollowUps` | data-issues/follow-up.ts:36 |
| 2,051 | 1 | - | `queryVelocity` | pods/velocity.ts:85 |
| 929 | 1 | - | `typeMismatch` | data-issues/detect.ts:86 |
| 769 | 1 | - | `customerTypeMismatch` | data-issues/detect.ts:129 |
| 755 | 1 | - | `unmappedSkuLines` | data-issues/detect.ts:347 |
| 705 | 1 | - | `loadThrough` | directory/distributors.ts:337 |
| 612 | 1 | - | `queryKehePos` | supply/kehe-po-load.ts:15 |
| 158 | 1 | - | `methodTotals` | sources/sales-overview.ts:572 |
| 149 | 1 | - | `orderRows` | sources/metric-records.ts:359 |
| 78 | 1 | - | `missingIndustry` | sources/metric-records.ts:171 |
| 56 | 1 | - | `accountEnrichmentStats` | sources/accounts.ts:141 |
| 49 | 1 | - | `loadDistributors` | directory/distributors.ts:154 |
| 48 | 1 | - | `loadFollowUps` | data-issues/follow-up.ts:36 |
| 24 | 1 | - | `loadToLines` | directory/distributors.ts:450 |
| 22 | 1 | - | `loadKeheFill` | directory/distributors.ts:564 |
| 22 | 1 | - | `companyHrefs` | directory/company-links.ts:15 |
| 18 | 1 | - | `hubspotOrderIds` | sources/metric-records.ts:420 |
| 14 | 1 | - | `geocodeIssues` | data-issues/detect.ts:387 |
| 14 | 1 | - | `geocodeIssues` | data-issues/detect.ts:387 |
| 11 | 1 | - | `chainNameOnly` | data-issues/detect.ts:263 |
| 10 | 1 | - | `queryKehePos` | supply/kehe-po-load.ts:15 |
| 2 | 1 | - | `dsdUnknownPartner` | data-issues/detect.ts:311 |
| 2 | 1 | - | `loadSalesTo` | directory/distributors.ts:398 |
| <1 | 1 | - | `loadPodCatalog` | directory/extras.ts:184 |

### One distributor (KeHE)

24 queries, 23 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 1,972 | 1 | - | `queryVelocity` | pods/velocity.ts:85 |
| 1,047 | 1 | - | `loadServed` | directory/distributors.ts:689 |
| 717 | 1 | - | `loadThrough` | directory/distributors.ts:337 |
| 292 | 1 | - | `querySupply` | supply/load.ts:40 |
| 49 | 1 | - | `loadDistributors` | directory/distributors.ts:154 |
| 22 | 1 | - | `loadToLines` | directory/distributors.ts:450 |
| 16 | 1 | - | `loadKeheFill` | directory/distributors.ts:564 |
| 3 | 1 | - | `resolveSubject` | activity/subject.ts:31 |
| 3 | 1 | - | `loadActivityFeed` | activity/queries.ts:39 |
| 2 | 1 | - | `loadSalesTo` | directory/distributors.ts:398 |
| 1 | 1 | - | `querySupply` | supply/load.ts:40 |
| 1 | 1 | - | `loadMonthlyTo` | directory/distributors.ts:649 |
| 1 | 1 | - | `resolveSubject` | activity/subject.ts:31 |
| 1 | 1 | - | `loadActivityFeed` | activity/queries.ts:39 |
| <1 | 2 | - | `loadPodCatalog` | directory/extras.ts:184 |
| <1 | 1 | - | `loadUpsellItems` | directory/extras.ts:206 |
| <1 | 1 | - | `loadUpsellItems` | directory/extras.ts:206 |
| <1 | 1 | - | `querySupply` | supply/load.ts:40 |
| <1 | 1 | - | `querySupply` | supply/load.ts:40 |
| <1 | 1 | - | `querySupply` | supply/load.ts:40 |
| <1 | 1 | - | `loadCompanyContacts` | activity/queries.ts:109 |
| <1 | 1 | - | `resolveSubject` | activity/subject.ts:31 |
| <1 | 1 | - | `cached` | activity/summary.ts:66 |

### One chain (Sprouts)

29 queries, 28 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 1,512 | 1 | - | `queryPodGaps` | pod-gaps/load.ts:82 |
| 992 | 1 | - | `queryNewCustomers` | new-customers/load.ts:66 |
| 697 | 1 | - | `buildCtes` | directory/sql.ts:100 |
| 664 | 1 | - | `loadAccountWithLocations` | directory/detail.ts:177 |
| 586 | 1 | - | `buildCtes` | directory/sql.ts:100 |
| 210 | 1 | - | `queryReorder` | reorder/load.ts:46 |
| 199 | 1 | - | `queryNewCustomers` | new-customers/load.ts:66 |
| 171 | 1 | - | `queryNewCustomers` | new-customers/load.ts:66 |
| 156 | 2 | - | `queryLocationRunRates` | run-rate-load.ts:93 |
| 118 | 1 | - | `buildCtes` | directory/sql.ts:100 |
| 57 | 1 | - | `buildCtes` | directory/sql.ts:100 |
| 51 | 1 | - | `buildCtes` | directory/sql.ts:100 |
| 35 | 1 | - | `loadActivityFeed` | activity/queries.ts:39 |
| 26 | 1 | - | `loadDistributorCompanies` | directory/detail.ts:101 |
| 18 | 1 | - | `loadChildren` | directory/detail.ts:208 |
| 17 | 1 | - | `loadActivityFeed` | activity/queries.ts:39 |
| 12 | 1 | - | `resolveSubject` | activity/subject.ts:31 |
| 9 | 1 | - | `resolveSubject` | activity/subject.ts:31 |
| <1 | 1 | - | `readFitState` | product-fit/store.ts:32 |
| <1 | 1 | - | `readFitState` | product-fit/store.ts:32 |
| <1 | 1 | - | `queryPodGaps` | pod-gaps/load.ts:82 |
| <1 | 1 | - | `loadPodCatalog` | directory/extras.ts:184 |
| <1 | 1 | - | `loadUpsellItems` | directory/extras.ts:206 |
| <1 | 1 | - | `resolveRoot` | directory/detail.ts:27 |
| <1 | 1 | - | `loadCompanyContacts` | activity/queries.ts:109 |
| <1 | 1 | - | `loadUpsellItems` | directory/extras.ts:206 |
| <1 | 1 | - | `resolveSubject` | activity/subject.ts:31 |
| <1 | 1 | - | `cached` | activity/summary.ts:66 |

### My Accounts

16 queries, 15 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 1,512 | 1 | - | `queryPodGaps` | pod-gaps/load.ts:82 |
| 1,156 | 1 | - | `buildCtes` | directory/sql.ts:100 |
| 1,089 | 1 | - | `queryReps` | reps/load.ts:65 |
| 992 | 1 | - | `queryNewCustomers` | new-customers/load.ts:66 |
| 210 | 1 | - | `queryReorder` | reorder/load.ts:46 |
| 199 | 1 | - | `queryNewCustomers` | new-customers/load.ts:66 |
| 171 | 1 | - | `queryNewCustomers` | new-customers/load.ts:66 |
| 156 | 2 | - | `queryLocationRunRates` | run-rate-load.ts:93 |
| 22 | 1 | - | `queryReps` | reps/load.ts:65 |
| <1 | 1 | - | `readFitState` | product-fit/store.ts:32 |
| <1 | 1 | - | `readFitState` | product-fit/store.ts:32 |
| <1 | 1 | - | `queryPodGaps` | pod-gaps/load.ts:82 |
| <1 | 1 | - | `readKind` | activity/reference.ts:37 |
| <1 | 1 | - | `repGrant` | reps/access.ts:16 |
| <1 | 1 | - | `readHidden` | reps/hidden-store.ts:22 |

### Stock Status

39 queries, 37 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 605 | 1 | - | `queryKehePos` | supply/kehe-po-load.ts:15 |
| 292 | 1 | - | `querySupply` | supply/load.ts:40 |
| 266 | 1 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| 240 | 1 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| 222 | 1 | - | `retailerPresenceCounts` | sources/sales-overview-trends.ts:246 |
| 208 | 1 | - | `channelCustomerTypeMonths` | sources/channel-trends.ts:357 |
| 145 | 1 | - | `accountRootsCte` | sources/account-hierarchy.ts:52 |
| 82 | 1 | - | `healthSnapshot` | sources/channel-trends.ts:205 |
| 77 | 1 | - | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 75 | 1 | - | `channelRevenue` | sources/sales-overview-trends.ts:216 |
| 75 | 1 | - | `trackedTypeRows` | sources/channel-trends.ts:257 |
| 74 | 1 | - | `skuCuts` | sources/distributor-through-queries.ts:90 |
| 68 | 1 | - | `loadKeheFill` | sources/kehe-fill.ts:25 |
| 65 | 1 | - | `salesToDcTrends` | sources/sales-to-dc-trends.ts:20 |
| 58 | 1 | - | `keheLeaders` | sources/kehe-overview.ts:575 |
| 56 | 1 | - | `healthSnapshot` | sources/channel-trends.ts:205 |
| 54 | 1 | - | `industryTotals` | sources/distributor-through-queries.ts:146 |
| 47 | 2 | - | `salesTotals` | sources/distributor-through-queries.ts:33 |
| 42 | 2 | - | `salesTotals` | sources/distributor-through-queries.ts:33 |
| 22 | 1 | - | `shippedWeeks` | supply/dc-supply-load.ts:97 |
| 17 | 1 | - | `keheLeaders` | sources/kehe-overview.ts:575 |
| 17 | 1 | - | `growthSlice` | sources/kehe-overview.ts:528 |
| 9 | 1 | - | `queryKehePos` | supply/kehe-po-load.ts:15 |
| 1 | 1 | - | `querySupply` | supply/load.ts:40 |
| 1 | 1 | - | `salesToTotals` | sources/sales-to-through.ts:153 |
| 1 | 1 | - | `queryDcSupply` | supply/dc-supply-load.ts:53 |
| <1 | 1 | - | `querySupply` | supply/load.ts:40 |
| <1 | 1 | - | `querySupply` | supply/load.ts:40 |
| <1 | 1 | - | `querySupply` | supply/load.ts:40 |
| <1 | 1 | - | `hubspotSyncTime` | dsd-territory-map.ts:175 |
| <1 | 1 | - | `loadSkuDisplayMap` | sources/sku-display.ts:8 |
| <1 | 1 | - | `queryDcSupply` | supply/dc-supply-load.ts:53 |
| <1 | 1 | - | `stockSyncedAt` | sources/kehe-overview.ts:432 |
| <1 | 1 | - | `latestStockPair` | sources/kehe-overview.ts:448 |
| <1 | 1 | - | `stockHistoryRows` | sources/kehe-overview.ts:380 |
| <1 | 1 | - | `stockRowsForRun` | sources/kehe-overview.ts:465 |
| <1 | 1 | - | `querySupply` | supply/load.ts:40 |

### Goals

28 queries, 27 different.

| ms | Runs | Dates | Function | File |
|---:|---:|---|---|---|
| 1,139 | 1 | - | `queryRetailerMap` | retailer-map.ts:38 |
| 210 | 1 | - | `queryReorder` | reorder/load.ts:46 |
| 179 | 1 | - | `day180Facts` | goals/facts.ts:247 |
| 156 | 2 | - | `queryLocationRunRates` | run-rate-load.ts:93 |
| 152 | 1 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| 140 | 1 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| 140 | 1 | - | `buildCtes` | directory/sql.ts:100 |
| 57 | 1 | - | `buildCtes` | directory/sql.ts:100 |
| 55 | 1 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| 53 | 1 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| 50 | 1 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| 45 | 1 | - | `loadChannelPods` | sources/channel-pods.ts:70 |
| 36 | 1 | - | `productFacts` | goals/facts.ts:152 |
| 19 | 1 | - | `retailerFacts` | goals/facts.ts:197 |
| 18 | 1 | - | `revenueFacts` | goals/facts.ts:124 |
| 16 | 1 | - | `chainIdsCte` | goals/facts.ts:175 |
| 14 | 1 | - | `fillFacts` | goals/facts.ts:182 |
| 6 | 1 | - | `distributorList` | goals/facts.ts:327 |
| 2 | 1 | - | `commerceFromReadModel` | door-commerce.ts:98 |
| <1 | 1 | - | `isAdminEmail` | auth/admin.ts:7 |
| <1 | 1 | - | `readGoalPlan` | goals/store.ts:43 |
| <1 | 1 | - | `readGoalPlan` | goals/store.ts:43 |
| <1 | 1 | - | `readGoalPlan` | goals/store.ts:43 |
| <1 | 1 | - | `readGoalPrefs` | goals/store.ts:300 |
| <1 | 1 | - | `readGoalPlan` | goals/store.ts:43 |
| <1 | 1 | - | `readGoalPlan` | goals/store.ts:43 |
| <1 | 1 | - | `hubspotSyncTime` | dsd-territory-map.ts:175 |
