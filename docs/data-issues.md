# Data issues

The app reports records it finds inconsistent in HubSpot or in orders. It never edits HubSpot to fix them. Each issue names the HubSpot property involved and the workflow or scheduled task expected to keep that property right, so one growing count points at the task that is behind.

- Page: `/admin/data-issues` (sidebar: Data issues). Grouped by expected owner. Each row has an "Open in HubSpot" link and each list has a CSV download.
- Needs attention: the Admin > Needs attention page (`/admin/needs-attention`) shows the same counts and links here. It is not on Sales Overview.
- Config: `src/lib/data-issues/config.ts` is the one place to edit owners, property names, titles, and explanations.

## Issue types

| `type` | What it flags | HubSpot property | Expected owner |
| --- | --- | --- | --- |
| `type_mismatch` | Account status calculated from orders (best status among its locations) differs from the account's HubSpot Type, or Type is blank | `type` | 2027 Refresh workflows |
| `customer_type_mismatch` | Per location: HubSpot Type says Key, Mature, New or At Risk Customer but there is no paid order in 180 days, or there is one but the Type is Past, another type or blank. Gives the likely reason (last order over 180 days ago, $0 or credit orders only, orders that are not retailer sales, orders on another company in the chain or at the same street address, no linked paid orders). Distributors, non-ordering chain parents and self-distribution stores are left out | `type` | 2027 Refresh workflows |
| `missing_industry_type` | HubSpot companies with no Industry Type | `industry_type` | Monthly distributor check / classification rules |
| `unclassified_orders` | Paid orders that match none of Direct, KEHE, DSD, UNFI | `ordering_method` | Direct weekly scheduled task (Tuesdays) |
| `chain_name_only` | Store has a KEHE/UNFI chain name but no parent company record, and is not itself a parent | `hs_parent_company_id` | Mid-month cleanup task |
| `dsd_no_through` | DSD partners in `src/config/dsd-partners.ts` with no retailer orders attributed. Distributors outside that table (Austin Wholesale Supply, Botanical Channel) show "No sales through data provided" and are not listed | `dsd_partner` | DSD weekly scheduled task (Thursdays) |
| `dsd_unknown_partner` | DSD orders whose DSD Partner label and Source Store are both missing from `src/config/dsd-partners.ts`. The app never guesses from names | `dsd_partner` | DSD weekly scheduled task (Thursdays) |
| `followup_key_no_contact` | Key accounts with no note, call, email or meeting in 30+ days (account and its locations) | `hubspot_owner_id` | Company owner |
| `followup_at_risk_no_outreach` | At-risk accounts with no outreach in 14+ days | `hubspot_owner_id` | Company owner |
| `followup_new_no_contact` | New accounts with no contact since their first order | `hubspot_owner_id` | Company owner |
| `followup_overdue_tasks` | Open HubSpot tasks past their due date | `hubspot_owner_id` | Company owner |

Sales follow-up thresholds live in `src/config/sales-follow-up.ts`. These rows come from the synced HubSpot activity (last 12 months). Each row shows owner, days since last contact, last order and last outreach. When the write buttons are on, rows also get "Log a call" and "Create follow-up task" shortcuts (JSON field `shortcuts`).
| `geocode_failed` | US Census Geocoder found no match, a tie, or there is no street address | `address` | Mid-month cleanup task |
| `geocode_approximate` | Census matched but flagged the match non-exact | `address` | Mid-month cleanup task |

The owner map (property to owner) is `PROPERTY_OWNERS` in the config file. Change it there and every list regroups.

## Possible duplicate old orders

A section of its own (`<OldOrderDuplicates />`, `src/components/old-order-duplicates.tsx`), not one of the lists above, because it has a choice to make: Keep or Exclude, admins only. It changes ARK, never HubSpot. Rows come live from `loadOldOrderDuplicates` (`src/lib/data-issues/old-orders.ts`). What gets flagged: [`hubspot-overview-segmentation.md`](hubspot-overview-segmentation.md#old-direct-orders-without-a-b--name).

## API

Read-only. Nothing in this route writes to HubSpot or to the database.

```
GET /api/data-issues                         counts for every type
GET /api/data-issues?type=<type>             every row of one type, JSON
GET /api/data-issues?type=<type>&format=csv  the same rows as CSV
```

Authentication, either of:

- `Authorization: Bearer <DATA_ISSUES_API_TOKEN>`. Set `DATA_ISSUES_API_TOKEN` in `.env.local` and on Vercel. Use a long random string.
- A signed-in browser session from someone on the invite list.

With no token set and no session, the route returns 401.

### Counts response

```json
{
  "ok": true,
  "generatedAt": "2026-12-20T01:02:03.000Z",
  "types": [
    { "type": "type_mismatch", "title": "...", "count": 85, "explanation": "...", "hubspotProperty": "type", "expectedOwner": "2027 Refresh workflows" }
  ]
}
```

### Rows response (`?type=`)

Top-level fields: `ok`, `generatedAt`, `type`, `title`, `explanation`, `hubspotProperty`, `expectedOwner`, `count`, `rows`.

Every row has:

| field | meaning |
| --- | --- |
| `id` | App record id |
| `name` | Company name, or `order number · company` for orders |
| `hubspotId` | HubSpot company id (order id for `unclassified_orders`), or `null` |
| `hubspotUrl` | Link to the record in HubSpot, or `null` |
| `detail` | One-line reason |

Each type adds its own fields next to those:

| type | extra fields |
| --- | --- |
| `type_mismatch` | `HubSpot Type`, `Status from orders`, `Owner`, `Last order`, `Lifetime revenue` |
| `customer_type_mismatch` | `Mismatch`, `Reason`, `HubSpot Type`, `Status from orders`, `Last paid order`, `State`, `Owner` |
| `missing_industry_type` | `State`, `Ordering Method`, `Owner`, `Last order`, `Revenue this year` |
| `unclassified_orders` | `Order number`, `Company`, `Order date`, `Amount` |
| `chain_name_only` | `Chain name`, `State`, `Owner`, `Orders`, `Revenue` |
| `dsd_no_through` | `Status`, `Owner`, `Sales to`, `First order date`, `Last order` |
| `geocode_failed` | `Address sent to Census`, `Result` (`no_match`, `tie`, `no_address`), `Owner`, `Revenue`, `Geocoded on` |
| `geocode_approximate` | `Address sent to Census`, `Result`, `Owner`, `Revenue`, `Geocoded on` |

CSV columns: `Issue, Name, HubSpot ID, HubSpot link, What is wrong, HubSpot property, Expected owner`, then the type's extra fields.

## Geocoding

Locations are geocoded with the US Census Geocoder batch endpoint (`/geocoder/locations/addressbatch`, benchmark `Public_AR_Current`). Results live in the `location_geocodes` table in our database: latitude, longitude, match status (`matched`, `tie`, `no_match`, `no_address`), quality (`exact`, `approximate`, `none`), the address sent, and the date. Nothing is written to HubSpot.

- A location is any company that appears on an order.
- Each HubSpot sync geocodes only new or changed addresses (an address hash is compared), up to 1,000 per sync, one batch of 1,000 at a time with a pause between batches.
- A Census failure never fails the sync. Unanswered rows are retried on the next sync.
