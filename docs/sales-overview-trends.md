# Sales Overview trends and retention

Sales Overview charts movement inside the selected period. The SKU and product-type tables stay period totals. The trend section sits above those tables.

## What each chart counts

| Chart | Grain | Orders included |
| --- | --- | --- |
| Revenue by channel | Week inside a single month, otherwise month. All time is the last 36 months. | Nationwide: HubSpot Direct `#B-`, plus sales *to* KEHE, UNFI, and DSD. A region uses Direct ship-to state and KEHE, DSD, and UNFI sales *through* to stores in that state. Warehouse invoices stay on Nationwide. |
| Total accounts | Same buckets | Distinct retailers with one of those HubSpot invoices in the bucket. |
| Revenue by SKU | Same buckets | Line revenue on those invoices. The five largest SKUs in the period, plus Other. Names come from the master SKU list when the code matches. |
| Revenue by product type | Same buckets | Same lines, folded with the product-family rules used by the table. |

Nationwide channel revenue does not include HubSpot `#K-`, `#DSD-`, or `#U-` sales through. A region does. Customer type (HubSpot company Type) is a current value, so there is no at-risk history chart.

## Retention

Both blocks ignore the Period filter and follow the region filter. A paid order is a HubSpot Direct order or a KEHE or DSD sale through, with a ship date and revenue above zero. UNFI orders, returns, and sales to the distributor do not count. Distributor account names stay out.

### Win-back

A retailer is on the list when it has one or two paid orders in its history, at least one of those in the past 365 days, and its latest paid order is more than 90 days ago. The headline is that count as a share of every retailer with a paid order in the past 365 days.

One panel toggles Industry Type, Channel, and Retailers. Industry Type lists every type (blank is Needs a type). Channel lists Direct, KEHE, and DSD. Each share is win-back retailers in that group divided by retailers in that group who ordered in the past 365 days. Channel uses the most recent paid order. A row filters the retailer list and switches to Retailers.

The retailer list is every win-back retailer, sorted by lifetime revenue of those paid orders. Owner is the HubSpot company owner. It stays blank until a company sync that reads `hubspot_owner_id`.

### Second order

The table is new accounts whose first paid order falls in the selected calendar year. The year control offers this year and the two before it, and starts on this year.

Columns are 30, 60, 120, 180, 240, and 360 days after that first order. A second order on day 45 counts at 60 days and every later checkpoint. Each row uses one cohort: the accounts old enough for the furthest checkpoint any of them has reached. Earlier columns use that same set, so the percent cannot fall. Later columns stay blank. Rows are Industry Type, then Direct, KEHE, and DSD. Channel is the channel of the first paid order.

## Tier account rows

Tier bands rank Direct retailers by revenue in the selected period, then split them by percentile of that ranked list (top 5% of accounts, next 5%, and so on). Each row also shows, as of today:

- distinct SKUs on Direct lines in the last 90 days
- Direct revenue in the last 90 days
- city and state
- Industry Type from the HubSpot company `industry_type`

## Industry Type

Dashboard Industry Type is the HubSpot **company** `industry_type` only.
