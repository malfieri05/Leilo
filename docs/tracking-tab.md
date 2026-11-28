# Sample / Order Tracking

The tab compiles tracking for sample orders and freight still in transit. ShipStation carries Shopify-tagged sample and POS or merch shipments; the LTL Google Sheet carries bulk B2B lines. **A row stays until 21 days after delivery** (in transit until a delivery date is known). Voided ShipStation shipments are hidden.

## POS tracking

ShipStation shipments joined to Shopify orders on the order name (`#B-…`, with or without the leading `#`). The Shopify tags must include `pos` or `merch` as a whole tag (case-insensitive). `merchandise` is also accepted as an alias for `merch`. Orders that also carry `sample` stay on Sample tracking instead.

## Sample tracking

Shopify wholesale orders whose tags include `sample` as a whole tag (case-insensitive). Rows sort by ship date, newest first. Line items come from synced order lines. When ShipStation has an **open** shipment for the same order name, carrier, status, and tracking link are shown. Orders with no ShipStation row yet still appear with Shopify data only. Once every ShipStation shipment for the order is delivered, the row drops off 21 days after that delivery date.

## LTL tracking

Google Sheets sync reads the [LTL workbook](https://docs.google.com/spreadsheets/d/1viANVX4mkdJvGksUwdufslMZlLgyKTGj39HYR2V96Zo/edit?gid=1098478317#gid=1098478317). Only the **BOLs for TLs** tab is used (`GOOGLE_SHEET_LTL_ID`, optional `GOOGLE_SHEET_LTL_GID` / `GOOGLE_SHEET_LTL_TAB`). The **KEHE POs** tab is ignored.

From column A (**Order #**), rows are kept when the id is a B2B wholesale order: `B-…` or `#B-…` (case-insensitive). FBA ids and other references are skipped. Stored ids normalize to `#B-…` for display.

Status `Delivered` uses the **Ship** date, or **Land** when Ship is blank, as the delivery date and sets the 21-day window from that date. The **Tracking** cell is the link when it is a URL. **PRO**, then **BOL**, is the tracking number when the Tracking cell is a URL or blank. **To** is the destination.

## Sync

On Sources, sync Shopify, ShipStation, and Google Sheets. ShipStation needs `SHIPSTATION_API_KEY` and `SHIPSTATION_API_SECRET`. The sheet needs `GOOGLE_SERVICE_ACCOUNT_JSON` and `GOOGLE_SHEET_LTL_ID`, shared to the service account.
