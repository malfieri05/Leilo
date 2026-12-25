# Lead model test: liquor stores, Florida

Run Dec 25, 2026 on ARK's data through Dec 24. No app code, tables or HubSpot records were changed. All counts are **locations**.

## Result

| Check | Bar | Result | |
| --- | --- | --- | --- |
| Census API key | works | `api.census.gov` answers "invalid key" | **Blocked** |
| Accuracy, without Census factors | highest-scored 20% hold at least 1.5x their fair share of top performers | **1.44x** on average (1.26x to 1.58x); 4 of 20 repeats reached 1.5x | **Fail** |
| Coverage, Overture alone | 70% of current Florida liquor customers | 27 of 39 (69.2%) | Just under |
| Coverage, Overture plus Florida's license file | 70% | **33 of 39 (84.6%)** | **Pass** |

**Part 2 was not started.** The Census key failed, and the part of the model that could be tested missed the accuracy bar. This is not a final verdict: income, marital status, age, density and daytime workers were never tested.

## What the number means

- **1.44x is weaker than it looks.** Top performers are more common in California (88 of 320, 27.5%) than elsewhere (38 of 310, 12.3%). Picking only California stores would already give about 1.4x.
- **It does not hold up inside states:** 1.28x in California, 0.90x in Colorado and 0.59x in Florida. The Florida figure rests on 4 top performers, so it says little by itself.
- **It mostly learned "dense city".** All five factors kept are counts of nearby businesses, which rise together in city centers. The 20 best Florida leads are all in central Miami.
- **Florida has little to learn from.** 4 of its 79 learning stores are top performers, and 42 are Past Customers. Counting Florida double does not fix that.

## Learning stores

| | Locations |
| --- | ---: |
| Industry Type is Liquor Store | 762 |
| No paid order | 114 |
| Customer for under 60 days | 18 |
| **Used for learning** | **630** |
| With a map position | 523 |
| Top performers (highest 20%) | 126 |

By state: California 320, Colorado 94, Florida 79, Alabama 38, Ohio 21, Massachusetts 17, others 61. State names were read as one state however they were typed. No distributor or sub-distributor remained after ARK's own rule and the HubSpot Type check. The 107 stores without a map position count as average in every factor.

Median monthly revenue is $169 for top performers and $67 for the rest.

### Choices the brief left open

- **Short histories:** months as a customer never count as less than 2 (your 60-day minimum). Otherwise one order placed on one day would divide by almost zero.
- **Reorder share** counts months from the first paid order to today, for Past Customers too. Stopping at the last order would give a store that bought once a perfect 100%.
- **12 full months** are December 2025 to November 2026.
- Agent 1's shared revenue helper is not in this branch, so the calculation sits in one place in the test script.

## Factors

A factor was kept if it separated top performers from the rest by a set margin (AUC at least 0.05 from 0.50) and pointed the same way in at least 95% of 200 resamples. Only the strongest measure per business type was used. AUC 0.50 means no difference.

| Kept | Top performers (median) | The rest | AUC | Share of score |
| --- | ---: | ---: | ---: | ---: |
| Yoga studios within 1 mile | 3 | 1 | 0.659 | 26% |
| Gyms within 1 mile | 13 | 8 | 0.646 | 23% |
| Liquor stores within 3 miles | 29 | 18 | 0.612 | 18% |
| Grocery stores within 1 mile | 7 | 5 | 0.606 | 17% |
| Smoke shops within 3 miles | 26 | 19 | 0.600 | 16% |

- **Dropped:** kava bars, on all three measures (AUC 0.48 to 0.52, and the direction flipped between resamples). Distance to the nearest liquor store was dropped for the same reason.
- **Not needed:** the other distances and counts, which repeat a stronger measure of the same business type.
- **Not tested (need Census data):** household income, married and single share, age mix, population density, daytime workers.

The score is the store's percentile on each kept factor, weighted by the share above.

## Accuracy check

Stores were split into five parts, keeping similarly named stores (likely one chain) together. The model chose its factors on four parts and scored the fifth, 20 times over with new splits. The method was written down before the first run, run once and not changed afterward. "Top performer" was ranked once across all 630 stores.

## Coverage check

Of 39 current Florida liquor customers (HubSpot Type not Past Customer):

| Source | Found |
| --- | ---: |
| Overture, liquor or beer/wine/spirits category | 27 (69.2%) |
| Florida package-store licenses (3PS family) | 26 (66.7%) |
| **Both together** | **33 (84.6%)** |
| Both, plus 4COP licenses (bars and stores with a bar) | 37 (94.9%) |

Three of the 12 Overture misses are there under another category (two as tobacco shops, one as a discount store). The license file is a free CSV from Florida DBPR and lists 2,447 active package-store licenses.

## 20 sample Florida leads

These are the model's top 20, not hand-picked. After removing 260 repeats at the same address, 83 existing HubSpot companies and 34 Past Customers ("Win back"), 2,129 Florida stores were left. 75 of them are possible existing accounts. HubSpot phone numbers are not in ARK's tables, so companies were matched on address and name only.

**Do not hand these to reps.** The last column shows why: 13 of the 20 have no active liquor license at that address, and some are not stores (Bacardi's office, for one). My Beverage Co and Mexcor both list all of Florida as DSD territory; My Beverage's territory is mainly smoke-shop wholesalers, and its last order in ARK is from November 2025.

| # | Store | Address | Phone | Score | Top reasons | Nearest customer (any type) | Active license at the address |
| ---: | --- | --- | --- | ---: | --- | --- | --- |
| 1 | Tippler Wines and Spirits | 350 NW 24th St, Miami, 33127 | 305-573-7743 | 96 | 22 yoga studios within 1 mi; 61 gyms within 1 mi; 45 grocery stores within 1 mi | Kava Villa, 0.2 mi | **none found** |
| 2 | Bunbury Miami | 2200 NE, Miami, 33137 | 786-452-1439 | 96 | 22 yoga studios within 1 mi; 65 gyms within 1 mi; 37 grocery stores within 1 mi | Kava Villa, 0.4 mi | **none found** |
| 3 | Edgewater Liquor | 2395 Biscayne Blvd Apt 104, Miami, 33137 | 305-381-0412 | 96 | 23 yoga studios within 1 mi; 64 gyms within 1 mi; 31 grocery stores within 1 mi | Kava Villa, 0.5 mi | EDGEWATER LIQUOR 3PS |
| 4 | Liquor Mart | 2525 NE 2nd Ave, Miami, 33137 | 305-764-3644 | 95 | 23 yoga studios within 1 mi; 69 gyms within 1 mi; 28 grocery stores within 1 mi | Kava Villa, 0.5 mi | **none found** |
| 5 | Bacardi Martini Usa | 2100 Biscayne Blvd, Miami, 33137 | 305-222-2734 | 95 | 21 yoga studios within 1 mi; 57 gyms within 1 mi; 36 grocery stores within 1 mi | Kava Villa, 0.5 mi | **none found** |
| 6 | Rep Liquors | 1451 NW 3rd Ave, Miami, 33136 | 305-572-0996 | 95 | 18 yoga studios within 1 mi; 52 gyms within 1 mi; 38 grocery stores within 1 mi | Kava Villa, 0.7 mi | **none found** |
| 7 | Smile Now Wine Later | 1750 N Bayshore Dr, Miami, 33132 | none | 95 | 16 yoga studios within 1 mi; 41 gyms within 1 mi; 32 grocery stores within 1 mi | Kava Villa, 0.8 mi | OPERA HOUSE 4COP |
| 8 | Brickell Station Liquor Center | 720 SW 2nd Ave, Miami, 33130 | 305-854-2625 | 94 | 17 yoga studios within 1 mi; 94 gyms within 1 mi; 44 grocery stores within 1 mi | Kava Villa, 2.2 mi | PUMP & MUNCH 2APS |
| 9 | Fm Liquors | 2820 NW 7th Ave, Miami, 33127 | 305-634-5262 | 94 | 16 yoga studios within 1 mi; 31 gyms within 1 mi; 34 grocery stores within 1 mi | Kava Villa, 0.7 mi | **none found** |
| 10 | Top Shelf Liquors | 700 SW 2nd Ave, Miami, 33130 | 305-856-1788 | 94 | 17 yoga studios within 1 mi; 93 gyms within 1 mi; 44 grocery stores within 1 mi | Kava Villa, 2.2 mi | JM TOP SHELF 3PS |
| 11 | Road Runner Liquor No 2 | 51 SE 1st St, Miami, 33131 | 305-372-8222 | 94 | 16 yoga studios within 1 mi; 90 gyms within 1 mi; 48 grocery stores within 1 mi | Kava Villa, 1.8 mi | **none found** |
| 12 | Rare Collects Liquor & Wine | 272 NW 36th St, Miami, 33127 | 786-641-5394 | 94 | 18 yoga studios within 1 mi; 48 gyms within 1 mi; 101 smoke shops within 3 mi | Kava Villa, 0.8 mi | **none found** |
| 13 | Puerto Viejo Wines | 14 NE 1st Ave #1210, Miami, 33132 | 786-454-9864 | 94 | 15 yoga studios within 1 mi; 85 gyms within 1 mi; 50 grocery stores within 1 mi | Kava Villa, 1.7 mi | **none found** |
| 14 | Ramax Liquor | 768 SW 8th St, Miami, 33130 | 305-285-5552 | 94 | 11 yoga studios within 1 mi; 61 gyms within 1 mi; 46 grocery stores within 1 mi | Vice City Kava, 2.0 mi | **none found** |
| 15 | Chandi Liquors | 14 SW 8th St, Miami, 33130 | 305-373-7710 | 94 | 17 yoga studios within 1 mi; 89 gyms within 1 mi; 39 grocery stores within 1 mi | Kava Villa, 2.3 mi | CHANDI LIQUORS 3PS |
| 16 | Tight Ashes, Inc. | Miami | none | 94 | 22 yoga studios within 1 mi; 56 gyms within 1 mi; 92 smoke shops within 3 mi | Kava Villa, 0.8 mi | **none found** |
| 17 | Vintage Liquor Midtown | 3301 NE 1st Ave, Miami, 33137 | 305-514-0307 | 93 | 22 yoga studios within 1 mi; 55 gyms within 1 mi; 97 smoke shops within 3 mi | Kava Villa, 0.7 mi | VINTAGE LIQUOR AND WINE BAR II 4COP |
| 18 | Liquor Downtown | 207 E Flagler St, Miami, 33131 | 786-425-2669 | 93 | 15 yoga studios within 1 mi; 79 gyms within 1 mi; 42 grocery stores within 1 mi | Kava Villa, 1.8 mi | **none found** |
| 19 | Chandi Liquors | Brickell, Miami, 33131 | 786-425-2669 | 93 | 15 yoga studios within 1 mi; 78 gyms within 1 mi; 42 grocery stores within 1 mi | Kava Villa, 1.8 mi | **none found** |
| 20 | Maison Mura / Wine + Spirits | 333 SE 3rd Ave, Miami, 33131 | 786-254-7613 | 93 | 15 yoga studios within 1 mi; 79 gyms within 1 mi; 35 grocery stores within 1 mi | Kava Villa, 1.9 mi | MAISON MURA 4COP |

A license for a different business name means that business holds it, not the lead.

## What I would change

1. **Fix the Census key, then rerun this test unchanged.** The key has the right format (40 characters), so the likely cause is that the activation link in Census's email was never clicked. Requesting a new key also works. Census publishes the same tables, and the jobs data, as free downloads that need no key, if you prefer that.
2. **Rank stores within their own state.** That stops the model from learning "California" and should be judged on new held-out splits.
3. **Require an active license in Florida.** It would remove most of the bad leads above. Other states need their own file, so each state's coverage has to be checked.
4. **Spread the list out,** with a limit per ZIP code or city. Otherwise every report fills up with one downtown.
5. **Set a minimum of top performers per state** (30, for example). Below it, say that the report relies on national stores.

Factors to consider, not tested: store size or number of employees, DSD delivery on the route, tourist areas, colleges nearby, chain or independent, and whether the store already sells other kava, CBD or hemp drinks.

## Sources

- **Overture Maps Places**, release 2026-12-16.0. US rows in the needed categories: about 455,000. Attribution: "© Overture Maps Foundation" plus the notices of the contributing sources.
- **Florida DBPR**, Retail Alcoholic Beverage Licenses (`bd4006lic.csv`), downloaded Dec 25, 2026.
- **2020 U.S. Religion Census** county files are free to download from usreligioncensus.org. Not used: they are only for display in Part 2.
- No race or ethnicity data was collected or used.

---

# Second test: method, fixed before any result

Written and committed before the Census or jobs data was joined to a single store. The learning stores, the performance score's three parts (50/30/20) and the Overture release are the same as in the first test. Neither the method nor the bar changes after this point.

## New factors and sources

| Factor | Source | Area |
| --- | --- | --- |
| Median household income; share aged 21-34, 35-44, 45-64, 65+; people per square mile | ACS 2020-2024 5-year summary files (B19013, B01001, B01003), land area from the 2024 Census boundary files | Block group; tract where the block group has no value |
| Married share; single (never married) share, of people 15+ | ACS B12001 | Tract |
| Jobs within 1 mile (daytime workers) | LEHD LODES8, all jobs, 2023 or the state's latest earlier year | Census blocks, by distance |

A store gets the area its map position falls in. All files are free downloads that need no key. No table on race or ethnicity is downloaded.

Each factor belongs to one group: income, marital, age, density, jobs, and the six business types from the first test. As before, only the strongest measure in each group can be kept.

## Version 1 (reference only)

The first test rerun with these factors added. Same stores, same splits, same rule for keeping a factor, same score. It decides nothing.

## Version 2 (the one that decides)

1. **Performance inside the state.** The three parts and the total are ranked among the store's own state. Top performers are the highest 20% of each state. States with at least 30 learning stores stand alone: California, Colorado, Florida and Alabama. All others are pooled by Census region (Northeast, Midwest, South, West), leaving out those four. Pooled stores help the model learn but are not used to judge it.
2. **Factors against the state's norm.** Each value becomes a percentile among all open liquor stores Overture lists in that state (a random 1,500 where there are more). Pooled stores are compared with their own state too.
3. **Stores without a map position.** If Overture lists a business at the same street number, street and ZIP code, its position is used. Stores still without one are ranked for performance but left out of learning and judging, because every lead has a position.
4. **Keeping factors.** Top performers are compared with the rest only inside the same state or pool, and the results averaged by number of comparisons, with Florida counted double. A factor is kept if its AUC is at least 0.05 from 0.50 and it points the same way in at least 95% of 200 resamples by chain. The score is the weighted average of the kept percentiles, as before.
5. **Held-out check.** Five parts, chain locations together, 20 new splits (new random seeds). Factors are chosen without the held-out part. Within each repeat, every store gets one held-out score. In each of the four states, take the highest-scored 20% and compare its share of top performers with the state's share. The four states combine as top performers found divided by top performers expected by chance.

### Version 2 passes only if all three hold

- **Accuracy:** the combined figure averages at least 1.5x over the 20 repeats.
- **Beats density alone:** the same stores ranked by population density, highest first, are judged the same way. "Clearly beats" means at least 0.15x higher on average, and higher in at least 90% of 1,000 resamples by chain.
- **Leads:** at least 18 of the top 20 Florida leads are real, open, licensed liquor stores and not customers.

Florida is also reported alone, with its number of top performers.

### Leads

- Overture liquor and beer/wine/spirits stores, not closed, one per address.
- **Florida:** an active package-store license (3PS family) at the same street number, street and ZIP code in the state file.
- **Elsewhere:** Overture status "open" and confidence of at least 0.9, labeled "license not checked".
- Matches with a HubSpot company are left out. Past Customers go to "Win back" and uncertain matches to a separate "Possible existing account" list.
- At most 20% of a list from one county (4 of 20), unless the report is filtered to one county or city.
- **Hand check:** each of the 20 needs an active license, independent evidence online that it is a liquor store in business, and no HubSpot company at its address or phone or under its name nearby. A lead that cannot be confirmed counts as a miss.
