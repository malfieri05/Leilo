# Direct tab

Retailers ordering from Leilo. This tab reads HubSpot Direct orders (`source = 'hubspot'`, `ordering_method = Direct`, `direction = direct`): `#B-` plus Rep Rally (`hs_tags` contains `RepRally`). Industry Type is the HubSpot company `industry_type`. Customer Type is HubSpot company `type`.

The connection uses `HUBSPOT_ACCESS_TOKEN` (service key).

## What counts

An order is Direct when HubSpot classified it as Direct from a `#B-` / `B-` name or the `RepRally` tag, the company is not KEHE Distributors, LLC, UNFI, or Rep Rally, and Industry Type is not a DSD distributor type. Sales TO KEHE, UNFI, or DSD stay off this tab.

A blank `industry_type` is **Needs a type**. Accounts whose type is Independent Distributor, Mainline Distributor, Regional Distributor, or Smoke Shop Cash and Carry/Distributor are left out.

Nationwide includes warehouse accounts whose names contain KEHE or UNFI. California and the Southeast leave those accounts out, matching Sales Overview.

## Period and activity

Revenue, PODs, product breakdowns, and the optional revenue-over-time chart follow the same period and region filters as Sales Overview. Ship date is HubSpot `hs_createdate`. Product names come from mapped HubSpot line items (Master SKU) after a HubSpot sync.

The 30-, 60-, and 90-day **location** counts are distinct store companies with a paid order, rolling as of today. **Accounts** for the same windows roll those stores to the top HubSpot parent, past any banner in between. A store with no parent counts as its own account. The type list is the HubSpot company Type on Direct retailers with a paid order, not a 90- or 150-day calculation.

**Top accounts** defaults to **By location** (each store). **By account** sums the same orders to the top HubSpot parent, so a banner under a chain counts as that chain. POD stays location × SKU.

## Still open

- Pushing carried SKUs and account quality onto HubSpot company records.
