# From revenue per customer to the average store run rate

The Goals page has two per-store numbers (Dec 26, 2026):

- **Revenue per customer** (plan metric): the year's total revenue ÷ active customers. Customers × this = total revenue,
  so it is the number the plan multiplies. 2027 goal: $1,619 ($6.00M ÷ 3,705).
- **Avg store run rate** (store health): what a typical store buys in a year, averaged over the stores that buy. It does
  not add up to total revenue.

This shows, in dollars, why the first is $1,525 and the second $1,274, step by step.

## Data

Measured on the test branch `agent1-goals`, reset from production on Dec 26, 2026, as of Dec 25, 2026. That is the same
as the Goals page's 2026 column before the year ends. Script: the read-only `tmp-bridge.ts` (not committed), using
the page's own loaders: `queryGoalFacts`, `queryLocationRunRates` + `averagedLocations`, and the Retailer Map doors that
the customer count reads.

| Input | Value |
| --- | ---: |
| 2026 revenue to Dec 25 (Total revenue goal's metric): Direct | $1,550,670 |
| KEHE purchases from Leilo | $1,168,482 |
| DSD distributor purchases from Leilo | $1,176,952 |
| **Total** | **$3,896,104** |
| Active customers (LOCATIONS, Total customers' count) | 2,554 |
| KEHE store sales in KEHE's reports, 2026 (at $2.99 a can) | $1,008,447 |
| DSD store sales in partner reports, 2026 (at $2.99 a can), not counting $8,468 at two companies with a distributor Industry Type | $993,028 |
| Locations counted in the run rate | 3,404 |
| Their run rates added up (annual) | $4,336,797 |

## The bridge

Each step changes one thing, in this order. The dollar change is per location.

| Step | What changes | Revenue | Locations | Per location | Change |
| --- | --- | ---: | ---: | ---: | ---: |
| Start | Revenue per customer: total revenue ÷ active customers | $3,896,104 | 2,554 | **$1,525** | |
| 1. Revenue not tied to a store | Distributor purchases are replaced by what stores bought through them, valued at Leilo's price | $3,125,076 | 2,554 | $1,224 | −$302 |
| 2. KEHE/DSD price basis | Those store sales at the $2.99 wholesale price the reports use, not Leilo's $2.61 (KEHE) and $2.09 (DSD) | $3,552,144 | 2,554 | $1,391 | +$167 |
| 3a. 12-month window | Calendar 2026 → the run rate's window, Dec 2025 to Nov 2026 | $3,721,518 | 2,554 | $1,457 | +$66 |
| 3b. Newer stores annualized | A store under 12 months counts its revenue ÷ months since its first order × 12 | $4,540,882 | 2,554 | $1,778 | +$321 |
| 4. 60-day rule | Stores under 60 days are left out: $204,085 of run rate, 89 of them active customers | $4,336,797 | 2,465 | $1,759 | −$19 |
| 5. No revenue in the window | 39 active customers with no paid order in the window (10) or none on record (29) | $4,336,797 | 2,426 | $1,788 | +$28 |
| 6. Self-distribution split | A chain's run rate is split over its active stores: 56 counted, against 59 such stores in the customer count | $4,336,797 | 2,423 | $1,790 | +$2 |
| 7. Stores no longer active | 981 Past Customers (978) and companies not on the map (3) with revenue in the window count in the run rate | $4,336,797 | 3,404 | **$1,274** | −$516 |
| | **Total change** | | | | **−$251** |

### Notes on each step

1. **Revenue not tied to a store, −$771K.** KEHE and DSD distributors bought $2.35M from Leilo in 2026. Their reports
   show stores buying $2.00M at the $2.99 wholesale price, which is $1.57M at Leilo's own price ($2.61 a can for KEHE,
   $2.09 typical for DSD; DSD partners' prices vary, so this is an estimate). The other $771K is stock still in their
   warehouses, stores that are not in the reports, and reports that run behind (KEHE's are a week or two late). Total
   revenue counts it; no store does. The DSD figure already leaves out $8,468 of sales to two companies with a
   distributor Industry Type, which the run rate does not count either. Direct needs no change: every 2026 Direct order is on a store.
2. **Price basis, +$427K.** Distributor reports give units, which ARK values at the $2.99 a can stores pay
   (`docs/ark-brain.md`, Pricing Assumptions), not at what the distributor paid Leilo.
3. **Window and annualizing, +$989K.** The run rate looks at the last 12 full months, not the calendar year (+$169K).
   2,077 of the 3,496 stores with a run rate are under 12 months old; each counts its revenue so far, spread over a full
   year (+$819K). This is the biggest step up: in a year with this many new stores, the run rate counts a full year for
   each of them, while total revenue only counts what they have bought so far.
4. **60-day rule, −$19.** 92 stores are under 60 days old. Their run rate is their first order, so they are left out of
   the average. 89 of them are active customers in the count.
5. **No revenue in the window, +$28.** Active customers with no paid order on record are not in the run rate.
6. **Self-distribution split, +$2.** Both numbers count a self-distribution chain store by store. The run rate divides
   the chain's revenue ($160,536 a year across 56 counted stores) by its active stores; the count saw 59 such stores.
   The chain's total is the same in both; only the store count differs.
7. **Stores no longer active, −$516.** The run rate counts every store with revenue in its last 12 full months, including
   stores now marked Past Customer. These 981 stores average $473 a year, against $1,598 for the other 2,423, and they add 981
   to the count. This is the biggest step down.

## Why the baseline is $1,525, not about $1,495

$1,495 × 2,554 customers is about $3.82M of 2026 revenue. Revenue had reached $3.84M by Dec 21 and $3.90M by Dec 25,
including a $159K jump between Dec 18 and Dec 21. The count is unchanged at 2,554. So the difference is orders since the
earlier figure was taken. The baseline keeps moving until Dec 31: the 2026 column says "not final". At $1,525 the
$1,619 goal is a 6.1% rise. If 2026 closes near $3.94M, the baseline will be about $1,540 and the rise about 5%.

## Which number to use

- **Planning and the revenue goal:** revenue per customer. Customer goal × it ≈ revenue goal, which the plan check beside
  it confirms (3,705 × $1,619 = $5.998M against $6.00M, within 1%).
- **Store health and sales targets per store:** the run rate. It leaves out what no store bought (distributor stock) and
  new stores' first weeks. It counts stores that stopped ordering in the last year, so it falls when stores lapse.
