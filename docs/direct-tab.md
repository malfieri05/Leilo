# Direct tab

Retailers ordering from Leilo. This tab reads HubSpot `#B-` orders classified as Direct (`source = 'hubspot'`, `ordering_method = Direct`, `direction = direct`). Industry Type is the HubSpot company `industry_type`. Customer Type is HubSpot company `type`.

The connection uses `HUBSPOT_ACCESS_TOKEN` (service key).

## What counts

An order is Direct when HubSpot classified it as Direct from a `#B-` / `B-` name, the company is not KEHE Distributors, LLC or UNFI, and Industry Type is not a DSD distributor type. Sales TO KEHE, UNFI, or DSD stay off this tab.

A blank `industry_type` is **Needs a type**. Accounts whose type is Independent Distributor, Mainline Distributor, Regional Distributor, or Smoke Shop Cash and Carry/Distributor are left out.

Nationwide includes warehouse accounts whose names contain KEHE or UNFI. California and the Southeast leave those accounts out, matching Sales Overview.

## Period and activity

Revenue, PODs, product breakdowns, and the optional revenue-over-time chart follow the same period and region filters as Sales Overview. Ship date is HubSpot `hs_createdate`. Product names come from the master SKU list when codes match. Until HubSpot line items sync, each order stores one line for the order total.

The 30-, 60-, and 90-day account counts are rolling windows as of today. Active, at-risk, and past use the same 90- and 150-day rules as Sales Overview, limited to Direct orders.

## Still open

- HubSpot line items for SKU mix.
- Pushing carried SKUs and account quality onto HubSpot company records.
