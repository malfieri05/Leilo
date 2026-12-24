# KEHE warehouse stock gap

Checked Dec 24, 2026 against commit `367c5b9` and a copy of the production database made that day. Nothing was changed. "DC" means a KEHE warehouse.

## Short version

- ARK gets stock for each DC. What it lacks is **sales for each DC**, because KEHE store orders do not say which DC shipped them. ARK therefore adds all DCs together.
- **The stock file already holds a usable answer.** KEHE's own weeks on hand for each DC and SKU are in it. The weekly rate they imply matches ARK's own rate closely: 9,371 against 9,086 units a week across all DCs, and within about 7% for each can and stick.
- The combined view hides shortages. Raspberry Hibiscus has 2.7 weeks across KEHE, but **Dallas has 0 cans on hand** with 4,752 on order, and Stockton has 24.
- **Next step:** send KEHE the request at the end of this report. While you wait, ARK can show weeks by DC from KEHE's own figures, labelled as an estimate.

## What ARK receives today

**Where it comes from.** A spreadsheet in the Google Drive folder "Stock Status Reporting", tab "Inventory Stock Status". The data is from KEHE Connect. The copy ARK reads has "Flagged" in its name and has colors, notes and a legend added before it reaches ARK.

**How often.** ARK looks on odd days of the month at 12:00 UTC and reads only the newest dated file. It has run three times:

| ARK read it | File |
| --- | --- |
| Dec 20 | 12-19-26 |
| Dec 21 | 12-19-26 again. The 12-21 file was saved about 4 hours later |
| Dec 23 | 12-21-26 |

**Date coverage.** One day. Each sync deletes the previous report from the stock table. The original copies table does still hold the rows from both files, so history can be rebuilt from Dec 19 on. Keep those copies.

**Size.** The current report has 85 rows (one per DC and SKU), 12 DCs and 10 SKUs.

| Field | Saved | Notes |
| --- | --- | --- |
| DC, SKU (UPC), description | Yes | |
| Quantity on hand | Yes | Single cans and sticks. 4-packs count as packs |
| Quantity on purchase order | Yes | Leilo stock on the way to the DC. No arrival date |
| Weeks on hand, weeks on PO | Yes | KEHE's figures, whole numbers only |
| Quantity on sales order | Yes | Store orders waiting |
| Vendor case pack | Yes, not used | 12 for cans, 6 for 4-packs, 120 or 60 for sticks |
| Notes | Only in the original copy | |
| Report date | No | Only in the file name |
| Units shipped from the DC | **Not in the file** | This is the gap |

Sample rows from the 12-21-26 file:

| DC | SKU | On hand | On PO | Weeks on hand | Weeks on PO | On sales order |
| --- | --- | --- | --- | --- | --- | --- |
| 41 Chino | Blackberry Orange can | 4,680 | 0 | 9 | 0 | 312 |
| 19 Dallas/Fort Worth | Raspberry Hibiscus can | 0 | 4,752 | 0 | 16 | 144 |
| 33 Stockton | Raspberry Hibiscus can | 24 | 4,212 | 0 | 17 | 84 |
| 18 Romeoville | Pina Colada can | 288 | 0 | 0 | 0 | 0 |
| 25 Portland | Lemon Lime stick | 390 | 0 | 390 | 0 | 0 |

## How ARK uses it

**Weeks of supply** (top of Stock Status, and on the KEHE distributor page): on hand in all DCs, divided by average weekly units KEHE shipped to stores over the last 8 weeks of HubSpot `#K-` orders. Red is under 2 weeks and amber is 2 to 4.

**Stock Status grid** (each DC and SKU): colored by KEHE's weeks on hand **plus** weeks on PO. Red is under 3, orange under 5, yellow under 7.

Because the grid counts stock on order, a DC can be empty and not show red. In the current report, 13 DC and SKU pairs have under 2 weeks on hand. **None of the 13 is red**, because stock on order brings every one to 5 or more combined weeks. That follows the rules in the report's legend, so it is not a bug, but nothing on the page says "low now, more coming".

| DC | SKU | On hand | On PO | Weeks on hand, estimated |
| --- | --- | --- | --- | --- |
| Dallas | Raspberry Hibiscus | 0 | 4,752 | 0 |
| Stockton | Tangerine Mango | 0 | 576 | 0 |
| Stockton | Raspberry Hibiscus | 24 | 4,212 | 0.1 |
| St. Augustine | Berry stick | 1 | 120 | 0.1 |
| Dallas | Pina Colada | 60 | 4,356 | 0.2 |
| Douglasville | Lemon Lime stick | 5 | 180 | 0.4 |
| Stockton | Pina Colada | 132 | 2,928 | 0.6 |
| Phoenix | Pina Colada | 204 | 2,304 | 0.8 |
| Bloomington | Lime Margarita | 60 | 288 | 0.9 |
| Chino | Raspberry Hibiscus | 660 | 3,744 | 1.0 |
| Miami | Raspberry Hibiscus | 204 | 4,728 | 1.0 |
| Miami | Pina Colada | 312 | 3,504 | 1.6 |
| Aurora | Moscow Mule | 36 | 132 | 1.7 |

## The gap

Weeks of supply is stock divided by weekly sales. By DC, ARK has the first number and not the second. All 27,172 KEHE store orders in ARK have a store, a week and a state. None has a DC or a ship-from city. They do carry a `#K-` order number, but I could not tell whether KEHE can trace it to a DC.

### Other problems

| Problem | What I found | Effect |
| --- | --- | --- |
| Sales arrive later than stock | On Dec 24 the newest sales week ended Dec 12. The stock file was from Dec 21 | A change in sales takes over a week to show. No sales weeks are missing since Nov 2024 |
| Stock file timing | ARK checks every other day. No warning if no new file arrives | Stock can be several days old |
| No history | Only the latest report is kept in the stock table | The page's 12-report chart and "stock went up" check never appear |
| Weeks are whole numbers | "0 weeks" can mean up to almost a week of stock | Low stock is the least precise |
| 0 weeks with stock on hand | 6 rows: 3 in Portland, 2 in Romeoville, 1 in Dallas | No recent sales, or a reporting gap. The file does not say which |
| Very high weeks | 10 rows at 26 weeks or more, up to 390 | Sales of a few units a week. Not a real forecast |
| Zero on hand | 2 rows, both with stock on order | Real shortages. A sold-out SKU could also drop off the report, and ARK would not notice |
| SKUs not listed at a DC | 4 to 10 SKUs listed per DC. 4-packs only in Portland and Chino | Not stocked and sold out look the same |
| Shipped is not demand | Over the last 8 weeks KEHE shipped $191,452 of $282,235 ordered (68%). 333 of 3,192 store orders shipped nothing | Weeks of supply looks better than it is when KEHE runs out |
| Units or cases | Everything matches single units. 72 of 85 on hand figures are full cases, and stick counts such as 1, 5 and 78 cannot be cases | Low risk. The file does not state the unit, so ask KEHE |
| Legend read as data | The 7 legend lines under the table are saved as empty Stockton subtotals | Causes a false "DC subtotals do not equal" warning. No quantity is affected |

## Ways to close it

| Option | Data needed | Who provides it | Effort | Accuracy |
| --- | --- | --- | --- | --- |
| **A. KEHE's own weeks by DC** | Already in the file. Weekly rate = (on hand + on PO) ÷ (weeks on hand + weeks on PO) | Nobody | Small | Good for steady cans. Poor for slow SKUs, and no answer for the 6 rows with 0 weeks. KEHE's method is unknown |
| **B. Keep every stock report** | The daily drop in on hand, plus receipts | Nobody. KEHE receipts make it better | Small. Needs a table change | Useful after 4 to 8 weeks. A delivery between two reports hides sales |
| **C. Match stores to a DC** | Which DC serves each store | KEHE or the broker for a real list. A nearest-DC guess needs nobody | Medium | Good with KEHE's list. Weak as a guess (see below) |
| **D. DC on each KEHE sales line** | A KEHE sales report with the shipping DC, loaded into HubSpot orders | KEHE or the broker, then your HubSpot import | Medium to large | Best. Real shipments, also gives fill rate by DC |
| **E. Weekly DC movement report** | Units shipped, received and on hand by DC, SKU and week | KEHE or the broker | Medium. One new import, HubSpot unchanged | Best for weeks of supply. No store detail |
| **F. Leilo's own shipments to each DC** | Already in HubSpot. Purchase orders show the DC city | Nobody | Small | A cross-check only. It shows what the DC bought, not what it sold |

### How the estimates compare

Units a week by DC. The three middle columns should agree if the methods were equally good.

| DC | On hand | KEHE rate (A) | Nearest DC guess (C) | Leilo shipped in, 26 weeks (F) | Weeks on hand by A |
| --- | --- | --- | --- | --- | --- |
| 01 St. Augustine | 1,807 | 270 | 478 | 400 | 6.7 |
| 12 Aurora | 2,520 | 836 | 855 | 756 | 3.0 |
| 14 Phoenix | 6,564 | 927 | 632 | 1,108 | 7.1 |
| 16 Bloomington | 1,890 | 529 | 82 | 529 | 3.6 |
| 18 Romeoville | 1,296 | 8 | 377 | 111 | 162 |
| 19 Dallas/Fort Worth | 3,694 | 999 | 666 | 968 | 3.7 |
| 25 Portland | 2,730 | 88 | 129 | 154 | 31 |
| 27 North East Maryland | 4,260 | 760 | 633 | 800 | 5.6 |
| 31 Miami | 3,624 | 617 | 278 | 1,014 | 5.9 |
| 33 Stockton | 4,041 | 979 | 1,257 | 1,191 | 4.1 |
| 41 Chino | 12,706 | 2,569 | 1,909 | 2,756 | 4.9 |
| 55 Douglasville | 4,717 | 789 | 556 | 1,305 | 6.0 |

A mostly follows F, which is independent of it. The nearest-DC guess is clearly wrong in places: it gives Romeoville stores that Bloomington appears to serve. It also leaves out 138 of the 788 stores (about 1,235 units a week) that have no map position. ARK Brain already lists the KEHE DC for some chains, for example HEB from Dallas and Meijer from Romeoville, which would help a real list along.

A DC total can also look healthy while one flavor is out, so show weeks by SKU inside each DC.

## Recommended next step

1. **Send the request below.** Ask for report 1 first. It closes the gap without changing HubSpot.
2. **While you wait, build option A.** Show estimated weeks on hand by DC and SKU, labelled "KEHE estimate", with "low now, more on order" kept apart from stock that is fine. Show no number where KEHE reports 0 weeks.
3. **Start keeping every stock report (option B).** Each new sync removes the last one from the stock table, and history is what will test KEHE's figures.

I could not see what KEHE Connect lets you download. Look there before you write, because report 1 may already be available.

## The request to send

ARK Brain names Greenspoon Sales as Leilo's broker starting December 2026. This works for them or for your KEHE contact.

> **Subject: Leilo sales and inventory by KEHE DC**
>
> Hi,
>
> We want to plan Leilo inventory by KEHE distribution center. Our stock status report shows on hand by DC, but our sales data does not show which DC shipped each order. Could you help with the following for supplier LEILO INC (02240825)?
>
> **1. Weekly movement by DC (most important)**
> One row per DC, UPC and week, as Excel or CSV:
> - Week ending date
> - DC number and name
> - UPC and KEHE item number
> - Units ordered by stores
> - Units shipped to stores
> - Units shorted or out of stock
> - Units received from Leilo
> - Units on hand at the end of the week
>
> Please include the last 26 weeks to start, then send it every week by email or a scheduled report. Please include DCs and items with zero on hand or zero sales.
>
> **2. Store to DC list**
> KEHE customer number, store name, address, city, state, ZIP and the DC that serves it. If a store can be served by more than one DC, please list each one.
>
> **3. DC on our sales report**
> Can the shipping DC number be added to each line of our current sales report? If so, how do we turn it on?
>
> **4. Questions about the Stock Status report**
> - Are quantities in single units or cases?
> - How are Weeks on Hand and Weeks on PO calculated, and over how many weeks of sales?
> - What does 0 Weeks on Hand mean when there is stock on hand?
> - Does an item stay on the report when it reaches zero?
> - Can we get weeks with one decimal, and expected arrival dates for purchase orders?
> - How soon after a week ends is its sales data final?
>
> If only one is possible now, number 1 helps us most.
>
> Thank you
