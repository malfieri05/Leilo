# Accounts, locations, distributors

The directory pages (`/accounts`, `/locations/[id]`, `/distributors`) reuse the definitions the dashboard already uses. Nothing here redefines them.

The app is read-only toward HubSpot companies, contacts, deals, and orders. Problems found in HubSpot data are reported on the Data issues page (`docs/data-issues.md`), not fixed by the app.

## Definitions

- **Location**: the HubSpot company an order is attached to (`orders.account_id`). One store company per order.
- **Account**: the chain root of a location. Found by following `hs_parent_company_id` (`account_root_id()`). A store with no parent is its own account and its own location. A parent company that also orders counts as one of its own locations, everywhere (directory, Chain Accounts, and the dashboard).
- **Distributor**: a HubSpot company whose Type is Active, Past, or Prospect Distributor. Sales *to* a distributor are invoices to that company. Sales *through* a distributor are retailer orders that went through KEHE, UNFI, or a DSD partner.
- **No parent record**: a store HubSpot knows only by a chain name (the KEHE or UNFI internal company name), with no parent company and no child companies of its own. It shows a "No parent record" badge. It is not routed to a chain yet. The 24 chain-name-only companies are in `docs/chain-name-only-companies.csv`.

Every count in the UI says Accounts or Locations.

## Status

- **Location status** is computed: Key (16+ paid orders, last order under 120 days), Mature (3-15), New (1-2), At Risk (120-179 days), Past Customer (stored HubSpot Type and no tracked status). Same rules as the dashboard Location snapshot. Each location is counted once.
- **Account status** is the best status among its locations, in this order: Key, Mature, New, At Risk, Past Customer. It does not use the HubSpot Type on the account company. Accounts whose Type disagrees with the calculated status appear on the Data issues page.
- **Retailer Map, Find Us and the active customer count use the HubSpot company Type instead** (Key, Mature, New, At Risk, Past Customer; the older plain CUSTOMER counts as Mature). A store with one of these Types is on the map with or without a paid order; distributors and chain parents that do not order are not. A self-distribution store with a blank Type takes its parent's. The order-based status above is the check: locations where the two disagree on whether the store is a customer are on Data issues under **Customer type mismatch**, with the likely reason. Code: `src/lib/retailer-map.ts`, `src/lib/customer-count.ts` (`activeCustomerCount`).

## Average monthly revenue (run rate)

One helper, `src/lib/run-rate.ts` (SQL twin in `src/lib/run-rate-sql.ts`), counted per LOCATION, all retailer channels:

- **12+ months as a customer** (first paid order on or before the first day of the window): paid revenue in the 12 full calendar months before the as-of month ÷ 12. A location that stopped ordering is still ÷ 12.
- **Newer**: all paid revenue from the first order through the as-of day ÷ max(1, days since the first order ÷ 30.44). A brand-new store's first order is its first month.
- **Under 60 days**: shown, labeled Too early, and left out of every average.
- **Annual** = monthly × 12. Channel pages use only that channel's orders and the first order in that channel.
- **Self-distribution chains**: the parent shows the chain's run rate; each store shows the chain's ÷ the chain's active locations.
- **A parent or chain** is the average of its locations' run rates (too-early and zero-revenue locations left out), with the too-early count beside it.
- `avgRevenuePerLocation({ territory, asOf })` (`src/lib/run-rate-load.ts`) gives the average over counted locations, and the same for locations 12+ months old.

Shown on location and account pages, the Accounts, Locations, Chain Accounts and My Accounts lists, the Leaders Accounts column, the industry table on Sales Overview, the Retailer Map popup, New Customers and the Reorder Radar (Revenue at risk = the overdue location's monthly run rate).

## Velocity

Per POD per week (`src/lib/pods/velocity.ts`, `velocity-model.ts`). Each POD's clock starts at that location's first paid order of the flavor or product. A POD 12+ months old counts its sales in the same 12-month window over the window's weeks; a newer one counts its sales since its first order over the weeks since then (at least 1, at most the window). PODs under 60 days are counted as too early and left out, and so are PODs with no sales in their span. Flavor, product type, channel and distributor velocity add up their PODs' sales and weeks. The monthly trend keeps its month-by-month formula.

## Self-distribution chains

A self-distribution chain has several stores; Leilo ships to one and it supplies the rest. The marker is the HubSpot company property **Self-Distribution** (`self_distribution`), copied to `accounts.self_distribution` by each HubSpot sync (read-only). When any company in a chain has it, every store under the chain's parent is **on the Retailer Map and the Find Us list**, with the chain's last order; a store with a blank HubSpot Type takes its parent's. The orders can sit on any store. Revenue stays on the store that has the orders. The parent record itself is not a store unless it has orders. These stores are geocoded for their pins, so one with an address the Census cannot place also shows on the Data issues page.

Everywhere else (dashboard Location snapshot, Accounts, Locations, My Accounts) a location still goes by its own orders. Code: `src/lib/sources/self-distribution.ts`, `src/lib/retailer-map.ts`.

## Order scope

Directory revenue uses the same orders as the dashboard Location snapshot: retailer paid orders (Direct plus through KEHE, UNFI, DSD), landed in the selected region, with distributor-named companies excluded. Account revenue is the sum of its locations, so nothing is counted twice.

## Industry

Always the custom HubSpot property `industry_type`, never the standard Industry. It is looked up by HubSpot company ID (table `hubspot_company_lookup`, rebuilt after each sync). A company name only matches a HubSpot company for rows that have no HubSpot ID, and only when the name is unique.

## Distributors

- **Type**: KEHE and UNFI by company name, DSD partner when `industry_type` is Regional or Independent Distributor, otherwise Other. Nothing in the data marks a broker.
- **Accounts served / Locations served**: accounts and locations with a paid order through the distributor in the selected region and period.
- **PODs** (points of distribution), from paid line items, counted as four separate numbers that are never added together, always in this order:
  - **Can PODs**, distinct flavors out of six: Raspberry Hibiscus, Blackberry Orange, Tangerine Mango, Pina Colada, Lime Margarita, Moscow Mule.
  - **Kava powder PODs**, distinct drink-mix flavors out of three: Berry, Lemon Lime, Orange (sticks and the Drink Mix Variety). Bulk kava powder (Vanuatu 1kg/5kg, traditional) does not count. The sheet still calls this POD type "Drink mix".
  - **Kava extract PODs**: 1 per location with a paid line whose crosswalk **Product Type** is Kava Extract.
  - **Kava flakes PODs**: 1 per location with a paid line whose crosswalk Product Type is Kava Flakes.
  - Extract and flakes are 0 or 1 for a location. For an account it is how many of its locations bought it; for a distributor, how many locations bought it through the distributor (or 1 when it bought it from Leilo and has no sales through).
  - Accounts and locations use the last 90 days; distributors use 12 months, ordered through the distributor, or bought by it when there are no sales through. The can field and column ids stay `skusCarried` / `skus` so saved column choices keep working; Kava powder is `mixPods`, the new two `extractPods` / `flakesPods`.
  - A location whose only cans are "Assorted – Flavor Not Reported (DSD)" shows "Carries cans (flavors not reported)" instead of 0 Can PODs.
- **SKU crosswalk**: each HubSpot line item name maps to a Master SKU through the Google Sheet "HubSpot Order Pipeline SKU Mapping" (`GOOGLE_SHEET_SKU_CROSSWALK_ID`), synced into `sku_crosswalk_skus` and `sku_crosswalk_lines` with every HubSpot sync. The sync saves each line item name and pipeline on `order_lines` (`line_name`, `line_pipeline`). Names match case-insensitively. Rule: `src/lib/directory/sku-pods.ts`, labels `src/config/sku-pods.ts`.
  - The sheet decides what counts. On the "SKU Crosswalk" tab, **POD flavors** lists the flavors one order of that Master SKU credits (semicolon-separated, blank = none), **POD type** is Can or Drink mix, and **Status** is Active, Retired, Sample or Non-product. Nothing about flavors or status is hard-coded in the app.
  - A pack credits every flavor in it, retired packs included (for example Classic Variety = Raspberry Hibiscus, Blackberry Orange, Tangerine Mango; Drink Mix Variety (60-pack) = Berry, Lemon Lime, Orange).
  - Formats carried (Single cans, 4-packs, Classic Variety, Mocktail Variety, Kava powder sticks, Drink Mix Variety (60-pack)) show under the count. Other Active products with no POD flavors (bulk kava powder, extract, flakes, shots, tinctures, capsules) are listed by product type; of these only Kava Extract and Kava Flakes count as PODs, as above.
  - "Not carried" suggests only Active items: missing can flavors, missing Kava powder flavors, 4-packs where the channel sells them (a paid 4-pack line item for that pipeline on the sheet), and the variety packs and Kava powder formats. Never Retired, Sample or Non-product items.
  - Revenue is unchanged: this only reads which products were bought.
- **Sales pages**: a POD there is one location carrying one flavor, so the Can PODs and Kava powder PODs tiles add up location × flavor for the selected region, period and channel. Kava extract and Kava flakes PODs count locations that bought that product type. Each tile opens a drawer by location with all four counts (the extract and flakes drawers list only the locations that bought it). The channel pages (Direct, DSD, KEHE, UNFI) have the same four tiles and a "PODs by flavor" table; Sales overview shows them in "Points of distribution", under "Location snapshot". Code: `src/lib/sources/channel-pods.ts`.
  - A line item name that is not on the sheet for its pipeline is listed on the Data issues page as "Unmapped SKU line item".
- **First order date**: the date of the first paid order Leilo sold to the distributor.
- **Fill rate**: only KEHE reports it. Everyone else shows "Not tracked".
- **No sales through data provided**: shown for a DSD or other partner when no retailer orders are attributed to it. Partners in the DSD table are listed under `dsd_no_through` on the Data issues page.
- **DSD matching**: by HubSpot company ID through the fixed table in `src/config/dsd-partners.ts`, never by name. An order is credited using its `dsd_partner` label or its `hs_source_store`, falling back to the other when one is blank. The company-level `dsd_distributor` dropdown uses the same table. Orders with an unknown label go to `dsd_unknown_partner`. Edit the table to add a partner. SMNR's own record rolls up into INFD (remove `childCompanyIds` to undo).

## Map pins

Street addresses of locations are geocoded with the US Census batch geocoder and stored in `location_geocodes` (see `docs/data-issues.md`). Store-level coordinates are not shown on the directory pages yet.

## Data layer

`src/lib/directory/`: `getAccounts`, `getAccount`, `getLocations`, `getLocation`, `getDistributors`, `getDistributor`. Each returns a `Loaded<T>` (`no-database`, `error`, `not-found`, `redirect`, or `ready`).

## Not available yet

- HubSpot emails: need the read token to have the email read scope. Notes, calls, meetings and tasks sync (last 12 months, read-only).
- Authorized-SKU lists. "Not carried" lists what could be added (see PODs above), not what a retailer has authorized.
