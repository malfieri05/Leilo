# Revenue truth

All B2B sales KPIs (Sales Overview, Direct, KEHE, DSD, UNFI) read HubSpot orders. Classifier: `classifyHubSpotOverviewOrder` in `src/lib/sources/hubspot-sales-segment.ts`. See [hubspot-overview-segmentation.md](hubspot-overview-segmentation.md).

## Source of truth

- **Orders:** HubSpot Commerce, `source = 'hubspot'`. Prefixes `#B-`, `#K-`, `#DSD-`, `#U-`, plus tag `RepRally`, plus the old Direct orders of 2022 and 2023 (rule in [`hubspot-overview-segmentation.md`](hubspot-overview-segmentation.md)).
- **Direct and sales TO:** `#B-` (and Rep Rally Direct) classified by company name and `industry_type`.
- **Sales through:** `#K-` KEHE, `#DSD-` DSD, `#U-` UNFI.
- **Industry Type:** HubSpot company `industry_type` only.
- **Ship date:** `fulfilled_date`, then `hs_processed_date`, then `hs_external_created_date`. See [hubspot-ark-key.md](hubspot-ark-key.md).
- **Shopify:** tracking and sample tags only. Not used for B2B revenue.
- **KEHE Google Sheet:** stock status only. Not used for sales through.
- **DSD Drive ALL SALES REPORTS:** not used for sales through.

Re-sync **HubSpot** from Data Sources after deploy. Overview and channel tabs stay on previous rows until that sync finishes.

## Sales to vs Direct vs through

| Intent | Prefix | `ordering_method` | `direction` | In headline / Direct KPI |
| --- | --- | --- | --- | --- |
| Leilo → retailer | `#B-` or tag `RepRally` | Direct | direct | Yes |
| Leilo → KEHE / UNFI / DSD | `#B-` | channel | to | Overview method cards; not Direct |
| Distributor → store | `#K-` / `#DSD-` / `#U-` | channel | through | Channel tabs only |

`#B-` plus Mainline Distributor, or `#B-` with no company, is Unclassified.

## Still open

- HubSpot line items: mapped after a HubSpot resync ([hubspot-line-item-sku-map.md](hubspot-line-item-sku-map.md)). Order revenue is still `hs_total_price` (includes merch). SKU mix is product lines only.
- Order-level cases ordered/shipped are not on the order object. Company `prior_3_months_fill_rate` is KEHE account fill (0–1).
