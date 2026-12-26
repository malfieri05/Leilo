# Proposal: saved totals for new custom ranges

Status: **proposal only, nothing built.** Weston decides.

## The problem

A date range nobody has opened since the last sync (a custom range, or a filter combination) cannot be preloaded, so
its first visit runs every query. After the Dec 26 speed round, a cold custom-range Sales overview on the 1 CU test
branch takes about 3.4 s (it was 4.5 to 5.7 s; 11 s on the live site before the round). Its 42 queries need about 3.9 s
of database time together, and the database has one processor, so the page cannot get under the 2.5 s target by
running them in a different order. The work itself has to shrink.

Where the time goes, per cold Sales overview (database time, each query alone):

| Part | Time | Why it is slow |
|---|---:|---|
| Crosswalk match (`podLineSql`) inside velocity, POD charts, top accounts | about 1.2 s | Each query matches every order line in the range to the SKU crosswalk again, then splits variety packs into flavors |
| Account roll-ups (`account_roots` recursive query) | about 0.5 s | Rebuilt by about 8 queries, each walking the parent chain of all 14,930 accounts |
| Industry and customer type per account (`hubspot_industry`) | about 1.2 s | About 12 queries join the lookup and classify each order again |
| Plain order totals | about 1 s | Already simple scans |

## What to save

Not "daily totals" in the usual sense: almost every Sales number is a distinct count (locations, accounts, PODs) or a
first/last date, which cannot be added up from daily rows without changing how they are counted. Saving the
**per-line and per-account facts** that every query recomputes keeps each query's own counting exactly as it is.

1. **`pod_lines`**: one row per order line that matches the crosswalk, with the order id, ship date, location,
   master SKU, POD type, flavor, flavor share of revenue and units, and the `first` flag. Exactly the rows
   `podLineSql` returns today, written by the same SQL once per sync.
2. **`accounts.root_id`**: each account's chain root, the value `account_roots` computes, saved by the sync.
3. **`accounts.industry_resolved`, `customer_type_resolved`, `ordering_method_resolved`**: the values the
   `hubspot_industry` join resolves, saved by the sync after `hubspot_company_lookup` is rebuilt.

The queries then read these columns instead of recomputing them. Their filters, groupings and counts stay the same.

## Expected effect

From the audit (fix 7, "whole match saved") and this round's measurements, on 1 CU:

| | Now | With saved facts (estimate) |
|---|---:|---:|
| Velocity query, year to date | 3.3 to 3.9 s | about 1.4 s |
| Database time, cold custom-range Sales overview | about 3.9 s | about 1.5 to 2 s |
| Cold custom-range Sales overview, local | about 3.4 s | about 1.5 to 2 s; live should then meet 2.5 s |

## Cost

| | |
|---|---|
| Storage | `pod_lines` about 112,000 rows, about 18 MB plus 10 MB of indexes. The new account columns are under 1 MB. At Neon's storage price this is cents a month. No plan change |
| Sync time | About 2 to 4 s more per sync (one `INSERT … SELECT` of the match, two `UPDATE`s of accounts), inside one transaction |
| Build effort | About 2 days: the tables, the sync step, switching about 15 queries, tests, and a full snapshot |
| Risk | Medium. The saved rows must be rebuilt whenever their inputs change: every order sync, a crosswalk sheet sync, an account sync, and a Product Fit change. A missed rebuild shows old numbers until the next sync |

## How every number stays the same

- The saved rows are written by the same SQL the queries run today (`podLineSql`, `accountRootSql`,
  `hubspotIndustryCte`), so there is one definition. The queries keep their own filters and counts.
- The rebuild runs in one transaction after each sync, before the new data version is published (the warm-up already
  waits for the sync), so no page reads half-built rows.
- A test compares the saved rows with a live run of the old SQL on the test branch, row by row.
- `npm run snapshot:save -- before --ref <base>`, then `-- after`, then `snapshot:compare` must show 0 differences in
  every group before it ships.
- The crosswalk and Product Fit pages trigger the same rebuild when they change, so their effect shows as it does today.
