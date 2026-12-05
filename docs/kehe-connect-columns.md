# KEHE Connect columns

KEHE **sales through** on the KEHE tab is HubSpot `#K-` orders. Sync HubSpot. This file is kept for **fill rate** (cases ordered / shipped) and **stock status** only:

1. **Stock Google Sheet (live):** Share the stock workbook with the ARK service account, set `GOOGLE_SHEET_KEHE_STOCK_ID`, then **Sync** on **Google Sheets** on Sources.
2. **CSV upload (stock or historical fill):** Sources → KEHE with the matching report type.

Do not store Connect passwords in the repo.

ARK Brain defaults: [KEHE sales workbook](https://docs.google.com/spreadsheets/d/1yJktDvRMk6alJVyaSDvTx3mv4vgCoObu/edit), [stock status workbook](https://docs.google.com/spreadsheets/d/1ps0wXg1Zi5JGnOIgmZ5OtBGpDvH4OufX/edit). Copy each spreadsheet id from the URL (`/d/THIS_PART/edit`). Copy the tab id from `#gid=THIS_NUMBER` into `GOOGLE_SHEET_KEHE_*_GID` when the pivot is not the first tab.

## Chains and Stores that ordered an Item

Report type: `sales-through`. Supplier and brand: Leilo. Use shipped dollars when the file has them.

Recognized headers (any one in each group):

- Retailer: Chain, Store Name, Store, Customer, Retailer, Account
- State: State, Region, Ship State
- Date: Ship Date, Shipped Date, Invoice Date, Date
- SKU: SKU, Item Code, Item, UPC
- Description: Product Description, Item Description, Description, Product
- Shipped dollars: Shipped Revenue, Shipped Dollars, Shipped $, Shipped Sales, Revenue, Sales Dollars, Dollar Sales, Dollars, Amount, Extended Price
- Units: Units Shipped, Eaches Shipped, Cans Shipped, Quantity Shipped
- Cases ordered: Cases Ordered, Qty Ordered, Ordered
- Cases shipped: Cases Shipped, Qty Shipped, Shipped Cases

If shipped dollars are missing, revenue is units times $2.66, or cases shipped times 12 cans times $2.66.

A monthly pivot also imports as sales-through. That file has Retailer Name, Main Store, Sub Store, and SKU, then a dollar column for each month under a year heading. Each nonzero month becomes one shipment on the first of that month. The store name supplies the state (`MONTEREY, CA`). The UPC inside the SKU label, such as `(850031385009)`, is the SKU. Pivot total rows are skipped. This file has no cases ordered or cases shipped, so fill rate stays empty.

## Stock Status Report

Report type: `stock-status`. Enterprise supplier: Leilo. The export may start with a few title rows. The parser uses the first row that contains both `DC` and `Weeks on Hand`.

Recognized headers:

- DC
- UPC or SKU
- Product Description
- Vendor Case Pack
- Quantity On Hand
- Quantity On Purchase Order
- Weeks on Hand
- Weeks on PO
- Quantity on Sales Order

A row with a DC and no UPC is stored as a DC subtotal. In the grouped export the DC name is only on that subtotal line (`Aurora, CO`), and the SKU lines under it leave DC blank. Those SKU lines keep the DC above them. City names map onto the DC codes below.

Each chart cell shows two figures. Weeks on hand is the predicted weeks of that SKU’s inventory at the DC. Weeks on PO is the predicted weeks of that SKU’s inventory on purchase order. Color still uses the two added together: red under 3 combined weeks, orange under 5, yellow under 7, green when a weeks figure is above 8 and the sales order is more than twice implied weekly demand.

The KEHE tab lists those two week figures for the latest pull, with units beside each bar. When more than one stock sync is stored, a second chart tracks weeks on hand and weeks on PO for a selected SKU across the last 12 pulls. Revenue and location counts chart over the selected period the same way as DSD. **Locations** are store companies on `#K-` orders. **Accounts** roll those stores to the HubSpot parent. Top retailers opens on **By location**.

DC codes: 01 St. Augustine, 12 Aurora, 14 Phoenix, 16 Bloomington, 18 Romeoville, 19 Dallas/Fort Worth, 25 Portland, 27 North East Maryland, 31 Miami, 33 Stockton, 41 Chino, 55 Douglasville.
