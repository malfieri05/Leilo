# Direct tab

Retailers ordering from Leilo. This draft reads Shopify wholesale orders on `leilosupply`. Shopify retailer accounts use the **shipping company** on the order when present (otherwise the buyer name or email). HubSpot companies enrich Industry Type, Customer Type (`type`), and Ordering Method when **`lower(trim(shopify name))` = `lower(trim(hubspot company name))`**. HubSpot orders stay out until they can be deduped against Shopify. Nothing is written back to HubSpot yet.

Do not store HubSpot portal passwords in the repo. The connection uses `HUBSPOT_ACCESS_TOKEN`.

## What counts

An order is Direct when Shopify classified it as Direct, the direction is direct, it is not excluded, revenue is above zero, and the tags are not sample, POS, or merch. Orders going to KEHE, UNFI, or a DSD warehouse are sales to the distributor (`ordering_method` is not Direct) and stay off this tab.

Industry Type comes from the matched HubSpot company (`industry_type`, then standard `industry` if custom is blank). The Shopify account value is used only when HubSpot is blank. A blank on both sides is **Needs a type**. Accounts whose resolved type is Independent Distributor, Mainline Distributor, Regional Distributor, or Smoke Shop Cash and Carry/Distributor are left out.

Nationwide includes warehouse accounts whose names contain KEHE or UNFI. California and the Southeast leave those accounts out, matching Sales Overview.

## Period and activity

Revenue, PODs, product breakdowns, and the optional revenue-over-time chart follow the same period and region filters as Sales Overview. Ship date places an order in the period. Product names come from the master SKU list when codes match.

The tab no longer includes the developer order audit (sample Direct orders / held out). Unmapped product-type revenue may include shipping lines or SKUs still missing from the master list—see the on-page note.

The 30-, 60-, and 90-day account counts are rolling windows as of today. Changing MTD to YTD does not change them. Active, at-risk, and past use the same 90- and 150-day rules as Sales Overview, limited to Direct orders. Those three counts, plus revenue, account counts, and revenue by Industry Type, also chart across the selected period. Top accounts rank Direct retailers in that period and show city, state, SKU count, and Industry Type.

## Still open

- HubSpot Commerce orders, once the private app can read them.
- Pushing carried SKUs and account quality onto HubSpot company records.
- A tighter match than company name when Shopify and HubSpot names differ.
