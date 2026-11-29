# Sales Overview trends and first-buy retention

Sales Overview charts movement inside the selected period. The SKU and product-type tables stay period totals. The trend section sits above those tables.

## What each chart counts

| Chart | Grain | Orders included |
| --- | --- | --- |
| Revenue by channel | Week inside a single month, otherwise month. All time is the last 36 months. | Shopify invoices only: confident Direct, plus sales *to* KEHE, UNFI, and DSD. Same rows as the method cards. Region limits Direct to that state set; warehouse invoices stay nationwide. |
| Total accounts | Same buckets | Distinct retailers with one of those Shopify invoices in the bucket. |
| Revenue by SKU | Same buckets | Line revenue on those invoices. The five largest SKUs in the period, plus Other. Names come from the master SKU list when the code matches. |
| Revenue by product type | Same buckets | Same lines, folded with the product-family rules used by the table. |
| At-risk accounts | Bucket end date | Every retailer channel (Direct, KEHE through, DSD through, UNFI through). An account is at risk at that date when its latest ship date is at least 90 days earlier and fewer than 150 days earlier. Distributor names are excluded. |

Channel revenue does not include HubSpot `#K-` or `#DSD-` sales through. At-risk history does, once those orders are synced.

## First-buy cohorts

These two cards ignore the Period filter. They use today.

An account is in the cohort when its **first** paid retailer order (any channel above) falls in the window:

- 12 to 3 months ago
- 24 to 3 months ago

Both ends are inclusive. The window stops three months ago so a second order has time to happen.

- **2nd order or more:** lifetime retailer orders ≥ 2, divided by the cohort size.
- **3rd order or more:** lifetime retailer orders ≥ 3, divided by the cohort size.

The older retention cards still follow the Period filter (buyers in that range, 1–2 orders, 3+ orders, reorder after the period end).

## Tier account rows

Tier bands still rank Direct retailers by share of revenue in the selected period. Each row also shows, as of today:

- distinct SKUs on Direct lines in the last 90 days
- Direct revenue in the last 90 days
- city and state
- Industry Type from the matched HubSpot company, with the Shopify value only when HubSpot is blank

## Industry Type

Dashboard Industry Type prefers the HubSpot **company** (`industry_type`, then standard `industry` when the custom field is blank). Shopify’s account industry is the fallback. HubSpot contacts are not synced.
