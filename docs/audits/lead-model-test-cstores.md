# Lead model test: C-Stores in California

The last scoring test. This method was written and committed on Dec 25, 2026, before any factor was compared with any store's performance. Only store counts had been looked at. Nothing below changes after the results, and no other state or Industry Type is tried if it fails.

All counts are **locations**.

## Learning stores

- HubSpot Industry Type is C-Stores, state is California (CA, California and ca are one state), at least one paid order, Past Customers included.
- Left out, as in the earlier tests: distributors and sub-distributors, and customers for under 60 days.
- Orders through Dec 24, 2026. That gives 269 stores, 111 of them Past Customers.
- A store without a map position takes the position of a business Overture lists at the same street number, street and ZIP code. Stores still without one count for ranking performance but not for learning or judging.

## Performance score

Same as before: 50% average monthly revenue, 30% reorders, 20% longevity, each as a percentile. Ranked among these California C-stores only. Top performers are the highest 20%.

- **Revenue:** paid revenue from December 2025 to November 2026 divided by months as a customer in that time, at least 2 and at most 12. A Past Customer uses the 12 months up to its last paid order.
- **Reorders:** share of calendar months, from the first paid order to today, with a paid order.
- **Longevity:** months from first to last paid order, up to 24.

## Factors

The same as Version 2 of the liquor store test, with convenience stores as the "same type":

| Group | Factors |
| --- | --- |
| Gyms, grocery stores, kava bars, smoke shops, yoga studios, other convenience stores | Distance to the nearest; number within 1 mile; number within 3 miles |
| Income | Median household income |
| Marital | Married share; single share |
| Age | Shares aged 21-34, 35-44, 45-64, 65+ |
| Density | People per square mile |
| Jobs | Jobs within 1 mile |
| **Chain** (new) | Chain or franchise brand, or independent |
| **Gas** (new) | Gas station, or not |

**Chain or franchise brand** is yes when the store's name, or the brand Overture gives it, is a known fuel or convenience brand (7-Eleven, Circle K, ampm, ARCO, Chevron, ExtraMile, Texaco, Shell, 76, Conoco, Phillips 66, Mobil, Exxon, Valero, Sinclair, Gulf, Speedway, Quik Stop, Kwik Trip, Wawa, Sheetz, QuikTrip, RaceTrac, Casey's, Maverik, Love's, Pilot, Flying J, TravelCenters, Rotten Robbie, United Oil, World Oil, Conserv Fuel, Fastrip, Stater Bros fuel, Costco gas), or when 10 or more California convenience stores or gas stations in Overture share its name after generic words (market, food mart, mini, gas, station, liquor and similar) are removed. A franchisee's Chevron counts as a franchise brand, whoever owns it.

**Gas station** is yes when the name includes a fuel brand or a word such as gas, fuel or oil, or when Overture lists a gas station at the same address or within 40 meters. ARCO and ampm count as gas. 7-Eleven counts only when a gas station is listed there.

Each value becomes a percentile among California's open convenience stores in Overture (a random 1,500), as in Version 2. That list is the convenience store category plus gas stations with a store in the name (mart, market, ampm, ExtraMile, 7-Eleven, Circle K and similar).

**Keeping factors:** as before. At least 0.05 from an AUC of 0.50, the same direction in at least 95% of 200 resamples by owner group, and only the strongest factor in each group. The score is the average of the kept percentiles, weighted by distance from 0.50. An unknown value counts as average.

## Held-out check

- Five parts, 20 repeats, with new random seeds. **Same-owner locations stay in one part:** the same HubSpot parent, chain name or matching store name. All stores of one brand (every 7-Eleven, for example) also stay together, because HubSpot does not say which franchisee owns which store.
- Factors are chosen and weighted without the held-out part. Every store gets one held-out score per repeat.
- Accuracy is the number of top performers among the highest-scored 20%, divided by the number expected by chance.

## Passes only if both hold

1. **Accuracy** averages at least **1.5x** over the 20 repeats.
2. **It beats population density alone**, judged the same way, by at least **0.15x** on average, and is ahead in at least **90%** of 1,000 resamples by owner group.

## Not driven by one brand, partner or metro area

The whole held-out check is repeated leaving out, one at a time, each brand, DSD partner and metro area with at least 10% of the stores judged. The accuracy is also worked out inside each of those partners and metro areas with at least 30 stores.

If the two bars are met but leaving out any one of them takes the accuracy below 1.2x, the score is **driven by that group**. It would be reported as such and not shown on the page. This can only turn a pass into a fail, never the reverse.

A second baseline is reported for context and decides nothing: ranking stores by DSD partner alone.

Metro areas: Los Angeles and Orange counties; Riverside and San Bernardino; San Diego; the San Francisco Bay Area (Alameda, Contra Costa, Marin, San Francisco, San Mateo, Santa Clara, Solano, Sonoma, Napa); Sacramento (Sacramento, Placer, El Dorado, Yolo); and the rest of the state.

## Coverage

How many current California C-stores (HubSpot Type not Past Customer, with a paid order) the source data contains, matched the same way as in the first test: same street number and street within half a mile or in the same ZIP code, or a shared name word within 100 meters, or a similar name within 400 meters. Two figures: listed as a C-store under the definition above, and listed under any convenience store or gas station category. The warning line is 70%.

## Sources

Overture Maps Places 2026-12-16.0; ACS 2020-2024 5-year summary files; LEHD LODES8 2023; Census 2024 boundary files. All free, no key. No race or ethnicity data.

---

# Results

Run once on Dec 25, 2026, after the method above was committed (`a502fb0`).

## The score fails, so the page shows no score

| Check | Bar | Result | |
| --- | --- | --- | --- |
| Accuracy | 1.5x on average | **1.05x** (0.48x to 1.35x; no repeat of 20 reached 1.5x) | **Fail** |
| Beats population density | 0.15x higher, and ahead in 90% of resamples | 1.05x against 0.96x: 0.09x higher, ahead in 54% of resamples | **Fail** |

1.0x is what picking at random gives. Allowing for chance, the true figure could be from 0.5x to 1.6x (90% range over resampled owner groups).

269 stores were ranked and 54 are top performers. 248 with a map position were judged, 52 of them top performers.

## Is it one brand, partner or metro area?

No single group explains it. Leaving out any one of them never reaches 1.5x.

| Left out | Stores judged | Accuracy | Density alone |
| --- | ---: | ---: | ---: |
| Stores with no known brand | 158 | 1.35x | 0.83x |
| 7-Eleven | 203 | 0.95x | 1.04x |
| Chevron | 220 | 1.17x | 0.91x |
| LAD | 58 | 1.05x | 1.67x |
| John Lenore | 203 | 0.98x | 0.89x |
| Los Angeles and Orange counties | 90 | 0.99x | 1.59x |
| San Diego | 199 | 1.19x | 0.93x |
| Rest of the state | 223 | 1.15x | 1.07x |

| Inside one group | Stores | Accuracy | Density alone |
| --- | ---: | ---: | ---: |
| LAD | 190 | 1.11x | 0.88x |
| John Lenore | 45 | 1.07x | 1.43x |
| Los Angeles and Orange counties | 158 | 1.00x | 0.83x |
| San Diego | 49 | 0.98x | 1.11x |

Ranking stores by DSD partner alone gives 1.22x, better than the model. That figure is not held out, so it flatters itself a little.

## Which factors had signal

Learned from all stores. AUC 0.50 means no difference.

| Kept | AUC | Kept in how many of 100 held-out models |
| --- | ---: | ---: |
| Independent rather than a chain or franchise brand | 0.40 for chains | 83 |
| Higher median income | 0.60 | 57 |
| Share aged 35-44 | 0.58 | 53 |
| Farther from another convenience store | 0.59 | 40 |
| Yoga studios within 1 mile | 0.58 | 36 |

- **The clearest one is chain or independent.** 28 of the 90 stores with no known brand are top performers (31%), against 24 of the 158 with a brand (15%).
- **Gas station or not** made no difference (0.52). Neither did gyms, kava bars, density or jobs nearby.
- None of these is strong enough to rank stores. They are leads for a person's judgment, not a score.

## Coverage

Of 162 current California C-stores:

| Source list | Found |
| --- | ---: |
| C-stores under the definition above | 67 (41.4%) |
| Any convenience store or gas station | **122 (75.3%)** |

Most misses in the first row are gas stations listed only by brand, such as "Chevron" or "76". The report therefore has to include gas stations to pass the 70% line.
