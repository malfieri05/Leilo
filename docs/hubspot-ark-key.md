# HubSpot → ARK key

Field map for Leilo B2B sales. Portal `21506788`. ARK reads orders through the private-app token (`HUBSPOT_ACCESS_TOKEN`), not a logged-in user.

Counts below are from 3 Dec 2026. They move as HubSpot syncs.

Related: [revenue-truth.md](revenue-truth.md), [hubspot-overview-segmentation.md](hubspot-overview-segmentation.md), [hubspot-line-item-sku-map.md](hubspot-line-item-sku-map.md).

## What the client wants, in HubSpot terms

Four ordering methods: Direct, DSD, KEHE, UNFI. UNFI has **no orders yet** and will not for a few months. When it does, it is the same shape as KEHE.

Keep **sales to** (Leilo’s invoice) apart from **sales through** (distributor’s sale to the store).

| Intent | Lives on | Name prefix | `direction` |
| --- | --- | --- | --- |
| Retailer buys from Leilo | Shopify → HubSpot order | `#B-` or tag `RepRally` | `direct` |
| Leilo invoices KEHE / UNFI / a DSD partner | `#B-` whose company is that distributor | `#B-` | `to` |
| KEHE sells to a store | Imported HubSpot order | `#K-` | `through` |
| DSD partner sells to a store | Imported HubSpot order | `#DSD-` | `through` |
| UNFI sells to a store | Same import pattern as KEHE, later | `#U-` | `through` |

Object type for all of those is HubSpot Commerce **Orders** (`0-123`). Deals are a separate object (some `#B-` names also exist as deals). ARK uses orders, not deals.

---

## Orders

API listed **112** order properties. The Properties UI shows **76** (hidden/calculated fields omitted).

### Prefixes and pipelines

| Prefix | Count | Pipeline | Stages | How it got into HubSpot |
| --- | --- | --- | --- | --- |
| `#B-` | ~12.7k search / ~15.4k `Source Store` Shopify | **Order Pipeline** | Open → Processed → Shipped → Delivered / Cancelled | Shopify integration |
| Rep Rally | Shopify names like `#4AL6NE6FJXCQOZ` | **Order Pipeline** | Same as `#B-` | Shopify via Rep Rally. Tag `RepRally`. Store company, not Rep Rally. |
| `#K-` | 23,004 | **KEHE Orders** | Shipped only | Import (`KEHE Orders - full load…`) |
| `#DSD-` | 8,621 shipped | **DSD to Retailer Orders** | Shipped | Import (`DSD Orders - full load…`) |
| `#DSD-R-` | 79 | **DSD to Retailer Orders** | Returned | Import (`DSD Orders - returns`) |
| `#U-` | 0 | (none yet) | — | Will follow KEHE |

`#DSD-R-` totals are negative. Classifier currently keeps any `#DSD-` name. Net through revenue should include them as returns, or drop the Returned stage on purpose — do not treat them as extra positive volume.

There is no `unfi_order_key` on the order object yet. Add it when UNFI import starts, matching `kehe_order_key`.

### Source Store (`hs_source_store`) — 100% fill

This is the channel label on the order. Use it before company `ordering_method`.

| `hs_source_store` | Orders | ARK channel | Partner slug |
| --- | --- | --- | --- |
| `florida-leilo.myshopify.com` | 15,410 | Direct / sales-to (by company) | — |
| `KEHE` | 23,004 | KEHE through | — |
| `UNFI` | 0 | UNFI through | — |
| `DSD – LAD` | 2,478 | DSD through | LAD |
| `DSD – Briggs Distributing` | 1,492 | DSD through | Briggs |
| `DSD – INFD` | 1,463 | DSD through | SMNR / INFD |
| `DSD – Alabev` | 727 | DSD through | Alabev |
| `DSD – Elite Brands` | 377 | DSD through | Elite |
| `DSD – Premier Island Brokerage` | 224 | DSD through | PIB |
| `DSD – Mexcor` | 193 | DSD through | Mexcor |
| `DSD – John Lenore` | 140 | DSD through | John Lenore |
| `DSD – My Beverage Company` | 35 | DSD through | My Beverage Company |
| `DSD – Gold Coast Distribution` (and similar) | ~1,201 | DSD through | Gold Coast |

Partner on DSD through: parse `DSD – {name}` from Source Store, or the second token of `dsd_order_key` (`DSD\|LAD\|61611500700\|2026-11-25`). Company `dsd_distributor` is the same idea as a checkbox on the **retailer**, not on the order.

INFD on Source Store is SMNR in `dsd_order_key` and in the DSD Partner enum (`SMNR`). Map both to one partner.

DSD Partner enum values that may still have little or no Source Store volume: Romano, Empire, Botanical Channel, Bellweather, James Mullen, Cali Sober. Structure still accepts a new `DSD – …` store name.

### Dates — do not use create date for through

| Property | UI label | `#B-` Shopify | `#K-` / `#DSD-` |
| --- | --- | --- | --- |
| `hs_createdate` | Object create date/time | Order created in Shopify | **HubSpot import time** (batch on 29 Nov 2026) |
| `hs_external_created_date` | Created Date | Shopify created | empty |
| `hs_processed_date` | Processed Date | Same day as Shopify | **Ship / report date** |
| `fulfilled_date` | Fulfilled Date (custom, Ethan Blattman) | Calendar ship date (~32% fill, Shopify-shaped) | empty |
| `hs_closed_date` | Closed Date | After fulfillment | Same as import time on through |

ARK today stores `shipDate` from `hs_createdate`, which piles every `#K-` / `#DSD-` onto the import day.

**Rule:** `fulfilled_date` first (Shopify calendar ship when present), then `hs_processed_date` (KEHE/DSD report date), then `hs_external_created_date`, then `hs_createdate`.

### Money

| Property | UI label | Notes |
| --- | --- | --- |
| `hs_total_price` | Total Amount | What ARK stores as revenue today |
| `hs_subtotal_price` | Subtotal Amount | Product dollars. Shopify `#B-16420` was $107.64 subtotal / $127.64 total (shipping $20) |
| `hs_shipping_cost` | Shipping Cost | Shopify only in samples |
| `hs_tax` | Tax Amount | |
| `hs_order_discount` | Discount | |

Through `#K-` / `#DSD-` samples have total only (no shipping line). For Direct, decide whether headline revenue is total or subtotal. Client “revenue is the top-line number the source already shows” → Shopify total includes shipping; KEHE/DSD totals look like product dollars.

### Idempotency keys (custom)

| Property | Example | Meaning |
| --- | --- | --- |
| `kehe_order_key` | `KEHE\|2026-01-10\|FOOD FOR THOUGHT - MARATHON, FL` | Channel \| processed date \| retailer label |
| `dsd_order_key` | `DSD\|Briggs\|61611036975\|2025-12-29` | Channel \| partner \| HubSpot company id \| date |
| Returns | `DSD-R\|LAD\|58304424886\|2026-11-24` | Same, with `DSD-R` |

Prefer these over HubSpot record id when upserting through rows. UNFI should get `UNFI|{date}|{retailer}` when import starts.

### Other order fields worth pulling

| Internal name | UI label | Use |
| --- | --- | --- |
| `hs_order_name` | Name | Prefix classifier |
| `hs_pipeline` / `hs_pipeline_stage` | Pipeline / Stage | Returned vs Shipped; Shopify Shipped vs Processed |
| `hs_fulfillment_status` | Fulfillment Status | Shopify: Fulfilled |
| `hs_tags` | Tags | Shopify: `airgoods`, `ParcelDelivery`, `stack` |
| `hs_object_source_detail_1` | Record source detail 1 | `Shopify` vs import batch name |
| `hs_shipping_address_state` | Shipping State | Direct `#B-` ship-to. Optional on the order read. Empty on `#K-` / `#DSD-` / `#U-`; those use the store company State. |
| `shipping_region` | Shipping Region | Custom; empty on samples |
| `hs_shipping_tracking_number` | Shipping Tracking Number | Shopify |
| `hs_external_order_id` | Order ID | Shopify numeric id |

---

## Line items (SKU)

Associations: `orders` → `line_items`. Scopes on the service key: `crm.objects.line_items.read`, `crm.schemas.line_items.read`, `crm.objects.products.read`.

Shopify UI example (`#B-16420`): `Variety Packs (36-Pack) | Classic Variety` × 1 at $107.64 → three flavor SKUs (12 RH / 12 BO / 12 TM), dollars split by can share.

Ingest reads those associations, then maps name + qty with [hubspot-line-item-sku-map.md](hubspot-line-item-sku-map.md) (`fixtures/hubspot-sku-map/`). If HubSpot returns no lines for an order, ARK still stores one line with `sku = order name`.

Cases ordered / shipped are **not** order properties. Fill at SKU grain needs mapped line-item qty (KEHE qty is cases, DSD qty is already cans). Account-level KEHE fill already exists on the **company** (below). Do not add KEHE/DSD cans to Order Pipeline cans.

---

## Companies

ARK already pulls companies. Two ingest names are wrong:

| ARK asks for | Actual HubSpot name | UI label |
| --- | --- | --- |
| `industry_type` | `industry_type` | Industry Type |
| `type` | `type` | Type |
| `customer_type` | **does not exist** | — |
| `ordering_method` | `ordering_method` | Ordering Method |
| `dsd_distributor` | `dsd_distributor` | DSD Partner |
| `distributor_territory` | **`territory`** | Distributor Territory |
| `industry` | `industry` | Industry (HubSpot default — **do not use** for Industry Type) |

### Industry Type (`industry_type`) — custom enum

Kava Bars; Smoke/Head Shop; C-Stores; Non-Alcoholic Bottle Shop; Cafe/Coffee Shop; Health, Wellness, and Fitness; Hospitality; **Mainline Distributor**; **Regional Distributor**; **Independent Distributor**; **Smoke Shop Cash and Carry/Distributor**; Independent Grocery; Conventional Grocery; Natural Chain Grocery; Supermarket; Alternative Health; On-Premise; Manufacturer; Universities/Colleges; Liquor Store; Supplement; Drug Store/Pharmacy; Specialty Retail; Partner; Misc; Sub-Distributor; Online Retailer.

Classifier DSD-to industries stay the distributor rows. Grocery / c-store / kava bar rows are Direct or through-retailer.

### Type (`type`) — HubSpot default, used as Customer Type

Key Customer; New Customer; Mature Customer; At Risk Customer; Active Distributor; Past Distributor; Prospect – Distributor; Past Customer; Prospect; Vendor; Partner; Reseller; Other. Older rows may still say Distributor Customer.

ARK shows the stored value and does not recompute it. HubSpot's rules: Key Customer is 16+ paid orders with the last paid order under 120 days ago. New Customer is 1–2 paid orders, last paid order under 120 days. Mature Customer is 3–15 paid orders, last paid order under 120 days. At Risk Customer is last paid order 120–179 days ago. Active Distributor ordered within 365 days; Past Distributor has not ordered in 365+ days; Prospect – Distributor was sampled or contacted and never ordered. Past Customer is last paid order 180+ days ago, or Lead Status Closed Lost – Business Closed. Prospect has no paid orders but was sampled or contacted. Type is blank when neither happened. Vendor supplies goods or services to Leilo. Partner, Reseller, and Other are non-retail relationships.

API may return `PROSPECT` while the UI shows Prospect. Through retailers are often **Distributor Customer**. Some DSD stores with orders are still Prospect in HubSpot (data quality, not ARK). Show those strings as stored.

### Ordering Method (`ordering_method`) — checkbox

DSD, Direct, UNFI, KEHE, Wholesale Site, Faire, Distributor, Affiliate.

A company can have more than one. Do not use this alone to classify an **order** — use the order prefix + Source Store.

### DSD Partner (`dsd_distributor`) — checkbox on the retailer

PIB, Elite, Alabev, Romano, Empire, LAD, Mexcor, CCHG, Briggs, 6th City, John Lenore, SMNR, Gold Coast, Botanical Channel, Bellweather, James Mullen, Cali Sober, Gusto, My Beverage Company.

### KEHE / UNFI fields already on the company

KEHE and UNFI are **parallel**. UNFI values are empty until go-live.

| KEHE | UNFI | Notes |
| --- | --- | --- |
| `kehe_dc` | `unfi_dc` | KEHE codes `01`…`55`. UNFI named DCs (Allentown, Atlanta, …) |
| `kehe_internal_company_name` | `unfi_internal_company_name` | Chain name, e.g. Sprouts Farmers Market |
| `kehe_first_order` | `unfi_first_order` | |
| `kehe_recent_order_date` | `unfi_recent_order_date` | |
| `kehe_prior_90_days_revenue` | `unfi_prior_90_days_revenue` | |
| `kehe_total_revenue` | `unfi_total_revenue` | |
| `kehe_skus` / `kehe_skus_3_months` | `unfi_skus_all_time` | |
| `prior_3_months_fill_rate` | `unfi_prior_3_months_fill_rate` | KEHE fill is **0–1** (0.769 = 76.9%). Not cases ordered/shipped |

There is also `kehe_order_key` on the **order**, and no UNFI twin yet.

### Order → company associations

| Prefix | Typical association |
| --- | --- |
| `#B-` Shopify | Often **none**. Company is on the contact (e.g. Airgoods Inc on Lisa Aguilera). Classifier then marks `missing_company_association` |
| `#K-` | Retailer. Sometimes **chain + store + extra** (Foodtown + Foodtown #587 + ARS) |
| `#DSD-` | Retailer (`Kava Roots The Vault`, `5K Liquor`) |

ARK picks the storefront company for the order (`pickHubSpotRetailerCompany`), not the chain. Parent Company (`hs_parent_company_id`) is stored on the child and used only when ranking **By account**. By location stays the company on the order. A blank parent with `kehe_internal_company_name` or `unfi_internal_company_name` can match one HubSpot company of that exact name. ZIP is the company `zip` property.

---

## Contacts

Primary contact is already pulled (lowest HubSpot contact id per company). Shopify Direct needs the reverse path: order → contact → company, or HubSpot has to associate the company on the order.

---

## What ARK stores vs what HubSpot has

| ARK field | Ingest |
| --- | --- |
| Segment | Prefix, then Source Store; `#B-` split by company name / `industry_type` |
| Ship date | `fulfilled_date` → `hs_processed_date` → `hs_external_created_date` → `hs_createdate` |
| Revenue | `hs_total_price` (Shopify total includes shipping) |
| SKU lines | Order → line items, then pipeline + name → [hubspot-line-item-sku-map.md](hubspot-line-item-sku-map.md). Missing lines still store the order name. |
| DSD partner | Order `hs_source_store` / `dsd_order_key`, then company `dsd_distributor` |
| Territory | Company `territory`, then `distributor_territory` |
| Customer Type | `type` |
| KEHE fill | Company `prior_3_months_fill_rate` is on the company (not yet a stored ARK column); sheet still for DC stock |
| Returns | `#DSD-R-` stored with negative totals; through SQL nets them |
| UNFI through | `#U-` / Source Store `UNFI`; 0 rows until import |

---

## Private app / service key scopes

User HubSpot scopes are not the ingest token. Line items need:

| Need | Scope in the picker |
| --- | --- |
| Line-item records | `crm.objects.line_items.read` |
| Line-item properties | `crm.schemas.line_items.read` |
| Product records | `crm.objects.products.read` |

Older 403 strings (`deal-line-item-read`, `inbounddb-product-library-read`) are not picker names.

For a **service key** or legacy **private app** static token (`pat-…`), save new scopes and keep the same `HUBSPOT_ACCESS_TOKEN`. OAuth access tokens must be re-authorized when scopes change. After scopes are saved, sync HubSpot.

Region does not need a new scope. `hs_shipping_address_state` is a standard order property on `crm.objects.orders.read`. After this ships, sync HubSpot again so Direct ship-to state is stored. Until that sync, Direct still falls back to the company State property.

---

## UNFI when it starts

No HubSpot orders, Source Store `UNFI` = 0, no `#U-` names, no order-level UNFI key.

Company object already has the UNFI twins of every KEHE rollup (DC, first/recent order, 90-day and total revenue, SKUs, 3-month fill). Ordering Method already includes UNFI.

When they import, expect:

1. Names `#U-` (same role as `#K-`).
2. `hs_source_store` = `UNFI`.
3. Pipeline like **UNFI Orders** / Shipped (mirror **KEHE Orders**).
4. `hs_processed_date` as ship date.
5. Optional `unfi_order_key` like `UNFI|{date}|{retailer}`.
6. Company association to the store, plus `unfi_internal_company_name` for the chain.

Classifier already has THROUGH UNFI / TO UNFI. No special UNFI hunt until the first file is imported.

---

## Ingest coverage

HubSpot sync is a checkpointed worker, not one full dump. Each Sources click or the cron (`/api/cron/hubspot`, `0 1,11,17,21 * * *` UTC: 5:00 AM, 11:00 AM, 3:00 PM, and 7:00 PM CST) runs up to four minutes in four lanes, each with its own saved place in `hubspot_sync_lanes`: orders (`#B-`, `#K-`, `#DSD-`, `#U-`, UNFI Source Store, `RepRally` and `Faire` tags), then companies and tickets, then the old Direct orders (`#FL-` and Airgoods numbers, see [hubspot-overview-segmentation.md](hubspot-overview-segmentation.md)), then contacts. A lane that runs out of time carries on from its saved place in the next sync, and every sync starts with orders, so new orders never wait for contacts. The Sources button continues automatically. After a lane's first full read, later runs only read rows with `hs_lastmodifieddate` at or after the time its last pass began (ten-minute overlap) and still page with `hs_object_id` so a busy day never hits HubSpot's 10k search cap. Orders and accounts upsert. Tickets and contacts upsert too, so a short slice cannot wipe the board. Set `CRON_SECRET` on Vercel; cron sends `Authorization: Bearer`.

Still open: company `prior_3_months_fill_rate` as a stored ARK column. Line-item mix needs a HubSpot resync after scopes.
