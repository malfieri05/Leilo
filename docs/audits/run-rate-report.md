# Run rate and HubSpot customer Type round: report

Written Dec 25, 2026. Commits `56ece2d` to `2ce9a2d` on `Weston-Branch` (after `69c6568`). Not pushed.

## Results

| Check | Result |
| --- | --- |
| Number snapshot, `69c6568` against `2ce9a2d` (same data, between two syncs) | 4,988,099 values. No revenue total changed. Every difference is an average, a run rate, a velocity input or Retailer Map membership (below) |
| Tests | 806 of 806 pass |
| Typecheck, build | Clean |
| Lint (changed files) | 1 error and 3 warnings, all already there before this round (`store-map.tsx` refs, two unused names in `sales-overview-shape.ts`) |
| Browser | Account and location pages, Reorder Radar, Data issues, Retailer Map and channel velocity; light and dark, phone width and 1280 wide |
| Senior review | No blockers. Every High finding and most Medium and Low findings fixed, each in its own commit (below) |

## The definition (one helper: `src/lib/run-rate.ts`, SQL twin `src/lib/run-rate-sql.ts`)

- **Location run rate** (average monthly revenue): paid revenue ÷ months as a customer, all retailer channels, per location. Distributors are not locations.
- **12+ months as a customer** (first paid order on or before the window's first day): revenue in the 12 full calendar months before the as-of month ÷ 12, even if it stopped ordering.
- **Newer**: all revenue from the first paid order through today ÷ max(1, days ÷ 30.44).
- **Under 60 days**: shown and labeled Too early, left out of every average.
- **Annual** = × 12. Per channel uses that channel's orders and first order only.
- **Self-distribution chains**: the parent shows the chain's run rate. Each store shows the chain's rate ÷ its active stores: stores whose HubSpot Type (own, else parent's, else root's) is Key, Mature, New or At Risk, plus the parent if it orders.
- **Parents**: the average of their locations' run rates. Too-early locations are left out and counted beside it.
- **My decision, for you to confirm**: averages also leave out locations with no revenue in their window. These are established stores that stopped ordering over a year ago, 1,012 nationwide today. Counting them as $0 would pull the national average from $106.51 down to about $82.
- **For Goals**: `avgRevenuePerLocation({ territory, asOf })` in `src/lib/run-rate-load.ts` returns the average plus an established (12+ months) version. Each active store of a self-distribution chain counts once.

## 0. Audit: every per-location, per-customer, per-POD or per-week average

| Where | What | Changed or left |
| --- | --- | --- |
| Leaders (Accounts side), all channel pages | Avg revenue / location | Changed to the average of each location's per-channel run rate, with the too-early count |
| Sales Overview industry table | Per month (per location) | Changed to the run rate average. AOV left |
| Retention / cohort charts | Avg revenue by location | Left: on the do-not-change list |
| Chain Accounts | Avg monthly revenue per location | Replaced by the parent run rate |
| Accounts, Locations, Chain Accounts, My Accounts lists; account and location pages | Avg monthly revenue | Added: sortable column and headline tile |
| My Accounts | Average order | Left; run rate columns added |
| Overdue cadence, Reorder Radar gap and times overdue | Days between orders | Left: a reorder rule, not revenue |
| Retailer Map popup | Avg monthly revenue | Added |
| New Customers | First order, weekly count | Left; run rate column added (Too early under 60 days) |
| Reorder Radar | Revenue at stake (sum of average orders) | Replaced by Revenue at risk (sum of monthly run rates, too-early left out); Average order column kept |
| POD velocity (channel pages, distributor pages) | $ and units per POD per week | Changed (item 3). The monthly trend keeps its month-by-month formula |
| POD charts, heat map, SPINS, Territories | Counts and shares | Left |
| KEHE weeks of supply, DC movement, stock flags | Weeks | Left: on the do-not-change list |
| Finance grocery ROI | ROI | Left: on the do-not-change list |

## Hand checks (as of Dec 25, 2026; window Dec 1, 2025 to Nov 30, 2026)

| Case | Location | Orders | Math | ARK |
| --- | --- | --- | --- | --- |
| 10-day store | Awake Store - Las Olas (FL) | 1: Dec 14, $127.64 | 11 days, so max(1, 0.36) = 1 month: $127.64 | $127.64, Too early |
| 45-day store | Village Wine & Spirits (CA) | 1: Nov 11, $538.20 (DSD) | $538.20 ÷ (44 ÷ 30.44) | $372.34, Too early |
| 4-month store | Sprouts #55 Mesa (AZ) | 8 KEHE orders since Aug 29, $383.04 | $383.04 ÷ (118 ÷ 30.44) | $98.81 |
| 15-month store | Sprouts #52 Yuma (AZ) | 16 since Sep 27, 2025; $691.44 in the window | $691.44 ÷ 12 | $57.62 |
| Stopped 8 months ago | Kamp Kava (FL) | 26 since 2022, last Apr 29, 2026; $429.37 in the window | $429.37 ÷ 12 | $35.78 |
| Self-distribution store | Ra Shop #5 (LA) | Chain's window revenue $18,420 | $18,420 ÷ 12 = $1,535, ÷ 14 active stores | $109.64; RA Shop parent $1,535 |

Ra Shop #8, a store with no orders of its own, also shows $110 on its page, as on the map.

## Too early today

93 locations nationwide (18 California, 21 Southeast).

## Average revenue per location: old and new

Old = paid revenue in the last 12 months ÷ locations with a paid order in them ÷ 12, which is what "revenue ÷ locations" gave. New = `avgRevenuePerLocation`, Dec 25.

| Territory | Old monthly | New monthly | Locations counted | Too early | New, established only (count) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nationwide | $88.09 | $106.51 | 3,406 | 93 | $152.27 (1,419) |
| California | $71.25 | $93.61 | 1,036 | 18 | $142.00 (258) |
| Southeast | $86.85 | $106.43 | 728 | 21 | $151.85 (298) |

The new figure is higher because each location is divided by its own months as a customer, not by the whole year. Locations with nothing in their window are left out.

## Velocity (item 3)

Per POD per week. Each POD's clock starts at that location's first order of that flavor or product. Weeks = days ÷ 7, at least 1, at most the 12-month window; when capped, only that many days of sales count. PODs under 60 days are shown and left out. All channels, nationwide, Jan 1 to Dec 24, 2026, before the cap fix:

| Product | PODs | Too early | $ per POD per week |
| --- | ---: | ---: | ---: |
| Can | 13,623 | 482 | $5.41 |
| Kava powder | 793 | 125 | $3.54 |
| Kava extract | 60 | 2 | $186.05 |
| Kava flakes | 12 | 9 | $75.88 |

A period now changes velocity only through its end date, because each POD runs on its own clock up to then. MTD, YTD and All therefore show the same velocity and the same "Revenue counted". The monthly velocity chart still follows the period.

## HubSpot customer Type as the source (item 4)

The Retailer Map, the Find Us list and the "listed on locator" rule now use the HubSpot company Type. A store with Key, Mature, New, At Risk or Past Customer shows with or without a paid order. Distributors and chain parents that do not order do not show. A self-distribution store with a blank Type uses its parent's. `activeCustomerCount({ territory, asOf })` in `src/lib/customer-count.ts` counts Key, Mature, New and At Risk locations from the cached map.

| Retailer Map, Dec 25 | Before | After |
| --- | ---: | ---: |
| Past | 1,926 | 1,983 |
| Mature | 926 | 923 |
| Key | 816 | 823 |
| At Risk | 443 | 419 |
| New | 394 | 392 |
| **Locations on the map** | **4,505** | **4,540** |
| Ordering locations with no customer Type (not shown) | 7 | 8 |
| Listed on Find Us (Key, Mature, New, At Risk) | 2,579 | 2,557 |
| Listed with a pin | 2,198 | 2,159 |

- **Added: 39 locations** (16 Key, 9 Mature, 4 New, 3 At Risk, 7 Past).
- **Removed: 4 locations**, whose HubSpot Type is none of the five: Rich Mathes (CO), Foodtown of West Palm Beach (FL), Kayf Kava (FL) and Consumer Orders (Direct).
- **Type changed: 75 locations**, mostly to Past (20 from At Risk, 13 from New, 13 from Mature). 32 locations joined Find Us and 54 left.
- **Pins**: 47 stores with a customer Type have no pin yet. The geocoder now picks them up on its next run.
- **Keil's (San Diego)**: back on the map. Three HubSpot companies share 7403 Jackson Dr:
  - "Keil's Fresh Food Store", New Customer, no orders. This is the one that is newly on the map.
  - "Keil's", At Risk, one KEHE order on Jun 27.
  - "Keil's", New Customer, one DSD order on Sep 21.
  - They look like duplicates; Data issues lists two of them. Not fixed.

### Customer type mismatch (new Data issues list), 85 locations

| Side | Likely reason | Locations |
| --- | --- | ---: |
| Paid order in 180 days, HubSpot not a current customer | HubSpot says Past Customer | 49 |
| | HubSpot Type is PROSPECT | 2 |
| | HubSpot Type is OTHER | 1 |
| | HubSpot Type is PARTNER | 1 |
| HubSpot says customer, no paid order in 180 days | Paid orders sit on another company in the same chain | 26 |
| | Last paid order over 180 days ago | 3 |
| | No linked paid orders | 2 |
| | Paid orders sit on another company at the same street address | 1 |

## Snapshot: what moved

Compared value by value, `69c6568` against `2ce9a2d`, against the same data:

- **No revenue total moved.** This covers revenue by channel, territory, distributor and product type; Leaders revenue and shares; the counts and AOV in the industry table (812 rows matched by industry); and weeks of supply.
- **Averages that moved:**
  - industry table "per month", 104 values;
  - Chain Accounts average monthly revenue, all chains, for example Sprouts $99 to $128;
  - self-distribution chains now show the chain's own rate, labeled as such (RA Shop $1,535, Sonder $6,980).
- **Replaced**: Reorder Radar "Revenue at stake" by "Revenue at risk".
- **New fields**: run rate on lists, Leaders, the map, New Customers and the Goals inputs.
- **Velocity**:
  - $ and units per POD per week;
  - POD-days;
  - "Revenue counted" and units on the velocity rows, which are the velocity's inputs, not a revenue total.
- **Retailer Map membership and types**: as above.

## Senior review findings and fixes

| Finding | Fix |
| --- | --- |
| High: territory averages counted a self-distribution chain once per ordering store | `8900f8a`: each active store counts once |
| High: a chain store's own page divided by one store fewer | `da8a592`: whether the parent orders comes from the whole chain |
| High: a chain store with no orders showed no run rate on its page | `8900f8a` |
| Medium: chain store count included Past and distributor stores | `da8a592` (Island Vibes 15 to 14) |
| Medium: capped velocity PODs counted more days of sales than weeks | `26d5db1` |
| Medium: industry table ignored the chain rule | `08e2acd` |
| Medium: SQL math had no tests | `d0e0bdc` (also the 59/60-day boundary and January window) |
| Medium: speed | `activeCustomerCount` reads the cached map (`f001003`). Snapshot timings per group are the same as before. Run rates still compute wherever the directory lists do; I left that, since timings did not move |
| Low: too-early rates added into Revenue at risk | `a1bf787` |
| Low: geocoder used another Type source | `5607897` |
| Low: too-early-only parents sorted among real averages | `1f47f20` |
| Low: CSV gaps, map note | `b6a7179` |
| Low: no-database behavior of the Goals loaders differed | `f001003` (both return null) |
| Low: snapshot did not cover the Goals loaders | `2ce9a2d` |

## Still open

- `npm run perf:live` after deploy needs your browser cookie.
- Please confirm: averages leave out locations with no revenue in their 12-month window (see above).
