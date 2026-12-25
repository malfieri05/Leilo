# HubSpot Sales Overview segmentation

Sales Overview reads HubSpot orders. The classifier is `classifyHubSpotOverviewOrder` in `src/lib/sources/hubspot-sales-segment.ts`. Industry Type is the associated company's `industry_type` only. Field names, prefixes, and Source Store labels: [hubspot-ark-key.md](hubspot-ark-key.md).

| Segment | Order name | Company | Stored method | Direction |
| --- | --- | --- | --- | --- |
| Direct | `#B-` or `B-`, or tag `RepRally` | Not a distributor industry, and not KEHE Distributors, LLC, UNFI, or Rep Rally | Direct | direct |
| TO DSD | `#B-` | Regional Distributor, Independent Distributor, Smoke Shop, Cash and Carry/Distributor, or Smoke Shop Cash and Carry/Distributor | DSD | to |
| TO KEHE | `#B-` | Name is KEHE Distributors, LLC | KEHE | to |
| TO UNFI | `#B-` | Name is UNFI | UNFI | to |
| THROUGH KEHE | `#K-` | Retailer on the order | KEHE | through |
| THROUGH DSD | `#DSD-` | Retailer on the order | DSD | through |
| THROUGH UNFI | `#U-` | Retailer on the order | UNFI | through |

`#B-` plus Mainline Distributor is Unclassified. A `#B-` order with no associated company is Unclassified (`missing_company_association`) unless ingest can follow order → contact → company. Other order names are ignored unless `hs_source_store` maps them (KEHE, DSD, UNFI) or the order tag is `RepRally`. Rep Rally Shopify orders keep alphanumeric names (`#4AL6NE6FJXCQOZ`); attach the store company, never the Rep Rally platform company.

### Old Direct orders without a `#B-` name

Two closed sets of old Shopify orders count exactly like `#B-`. The rule is `oldDirectKind` in `src/lib/sources/hubspot-old-direct.ts`, and every part must match:

| | `#FL-` orders | Airgoods orders |
| --- | --- | --- |
| Order name | `#FL-` and exactly 4 digits | `A` or `S` and exactly 6 digits, no `#` |
| Source Store | `florida-leilo.myshopify.com` | `florida-leilo.myshopify.com` |
| Created in Shopify | Apr 1 to Jul 31, 2022 | Aug 1 to Dec 31, 2023 |
| Order tag | Any | `airgoods` |
| Order total | Above $0 | Above $0 |
| Orders found Dec 24, 2026 | 54 | 20 |

A new old order of $0 is not saved. After an order is saved, every change in HubSpot reaches ARK.

**Possible duplicates.** An old order is flagged when the same company has a paid `#B-` order within $1 and 3 days (each `#B-` order can match one old order). Two old orders never flag each other: a store that buys the same thing twice is reordering, like `#FL-1056` and `#FL-1061` (Kava Daddy, $265.92 each; Weston, Dec 24, 2026). No order is flagged today.

A flagged order is saved in `orders` at $0 with no lines, like a cancelled order, so no total counts it. Its real amount and lines are in `old_order_duplicates`. An admin picks Keep (the order counts) or Exclude (it stays at $0), and a sync never changes that choice. If an order is excluded and the order it matched is later cancelled, it comes back as one to check, because neither counts then. The sync message names the orders that need a choice or a second look. Code: `src/lib/sources/old-order-duplicates.ts`, called by `persistBundle` on every HubSpot save.

Headline revenue, SKU mix, and channel trends sum Direct and sales TO only. Sales through is HubSpot `#K-` / `#DSD-` / `#U-` on the channel tabs and the through side of the distributor panel. Shopify, the KEHE sales sheet, and DSD Drive reports are not used for those KPIs.

Order revenue is HubSpot `hs_total_price`. Ship date is `fulfilled_date`, then `hs_processed_date`, then `hs_external_created_date`. Through KEHE/DSD returns (`#DSD-R-`) store negative totals and net out of through revenue. Line items map to Master SKUs ([hubspot-line-item-sku-map.md](hubspot-line-item-sku-map.md)); an order with no lines still stores one line for the order total.

After deploy, sync HubSpot on Data Sources. The sync note reports how many orders matched these prefixes and how many were unclassified.
