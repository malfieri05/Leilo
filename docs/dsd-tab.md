# DSD tab

This tab is DSD partners’ sales **through** to retailers. Leilo’s invoice **to** a DSD partner is HubSpot `#B-` on Sales Overview. Through data is HubSpot `#DSD-`, tied to the retailer company. The company’s **DSD Partner** (`dsd_distributor`) names the distributor.

## Live sync

Sync **HubSpot** on Data Sources. DSD Drive ALL SALES REPORTS is no longer the sales source.

## Historical Drive notes

Share **ALL SALES REPORTS** with the ARK service account was the old ingest. Each **subfolder** is one DSD partner. That sync is disconnected.

Default folder id (override with `GOOGLE_DRIVE_DSD_REPORTS_FOLDER_ID`): `1oaDSJkEOTiYO-61gbZFQx068Rff9eN1P`. Partner folders with no file yet are skipped; the tab still works for partners that have data.

Native **Google Sheets** work best. Excel (`.xlsx`) on Drive is also supported. Excel-only previews in Drive (not converted to Google Sheets) may fail — use **Save as Google Sheets** or upload CSV.

## Manual CSV

Upload each partner’s CSV on Sources and type that partner’s name. ARK stores the name as a stable slug.

Do not store portal passwords in the repo.

## Columns the file can use

- Retailer: Account, Store Name, Customer, Retailer, Chain, Store
- State: State, Region, Ship State
- Date: Ship Date, Shipped Date, Invoice Date, Order Date, Date
- SKU: SKU, Item Code, Item, UPC
- Description: Product, Description, Item Description
- Dollars: Revenue, Sales Dollars, Dollar Sales, Dollars, Amount, Extended Price, Total
- Cases: Cases Shipped, Cases Ordered, Cases
- Units: Units, Qty Shipped, Quantity, Qty, Eaches

Dollars win. If the file has units only, a can is $2.99 and a stick is $1.50. A case with no dollars is 12 cans, or 24 cans when the SKU says 4-pack.

Industry Type comes from a HubSpot company with the same retailer name. A blank stays **Needs a type**.

## DSD tab UI

- **Locations** counts distinct stores with through-partner revenue in the selected period and region (partner filter when set). **Accounts** rolls those stores to the HubSpot parent.
- **Territory coverage** map includes HubSpot companies whose Industry Type is Regional Distributor, Independent Distributor, or Smoke Shop Cash and Carry/Distributor, and whose Type is Active Distributor. **Distributor Territory** shades a whole state, the named counties, or a circle around a greater-city area. The pin is the Census street match for the company’s HubSpot street, city, state, and postal code. A company with no match stays in the list and is not pinned. Click a pin for sales to the distributor, sales through to retailers, retailer count, and SKUs carried.
- **Top accounts** rolls stores to the HubSpot parent. **Top locations** is each store. Both rank by through revenue.
- **Partners** lists each distributor’s through revenue against the same period last year, plus Key, New, Mature, and At Risk customer counts (and the change versus last year).
- **Revenue over time** and **locations over time** use ship-date month (or week for MTD) buckets with Chart / Table toggles. Locations are distinct store companies, not parent chains.

## Still open

Writing retailer name, address, Industry Type, and the order back to HubSpot. Partner-specific file layouts. Scheduled email or portal pulls.
