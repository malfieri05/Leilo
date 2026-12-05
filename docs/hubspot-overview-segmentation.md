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

Headline revenue, SKU mix, and channel trends sum Direct and sales TO only. Sales through is HubSpot `#K-` / `#DSD-` / `#U-` on the channel tabs and the through side of the distributor panel. Shopify, the KEHE sales sheet, and DSD Drive reports are not used for those KPIs.

Order revenue is HubSpot `hs_total_price`. Ship date is `fulfilled_date`, then `hs_processed_date`, then `hs_external_created_date`. Through KEHE/DSD returns (`#DSD-R-`) store negative totals and net out of through revenue. Line items map to Master SKUs ([hubspot-line-item-sku-map.md](hubspot-line-item-sku-map.md)); an order with no lines still stores one line for the order total.

After deploy, sync HubSpot on Data Sources. The sync note reports how many orders matched these prefixes and how many were unclassified.
