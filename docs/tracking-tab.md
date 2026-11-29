# Sample / Order Tracking

The tab compiles sample orders, POS shipments, and LTL freight. ShipStation carries Shopify-tagged sample and POS or merch shipments; the LTL Google Sheet carries bulk B2B lines. Sample and LTL rows stay when the ship date is within the last two months. A POS row stays until 21 days after delivery. Voided ShipStation shipments are hidden.

## POS tracking

ShipStation shipments joined to Shopify orders on the order name (`#B-…`, with or without the leading `#`). The Shopify tags must include `pos` or `merch` as a whole tag (case-insensitive). `merchandise` is also accepted as an alias for `merch`. Orders that also carry `sample` stay on Sample tracking instead.

## Sample tracking

Shopify wholesale orders whose tags include `sample` as a whole tag (case-insensitive) and whose ship date is within the last two months. Newest ship dates are first. **Company** is the Shopify shipping company, then the account name when that field is blank. Line items come from synced order lines. ShipStation adds carrier, status, and the tracking link when the order name matches.

## LTL tracking

Google Sheets sync reads the [LTL workbook](https://docs.google.com/spreadsheets/d/1viANVX4mkdJvGksUwdufslMZlLgyKTGj39HYR2V96Zo/edit?gid=1098478317#gid=1098478317). Only the **BOLs for TLs** tab is used (`GOOGLE_SHEET_LTL_ID`, optional `GOOGLE_SHEET_LTL_GID` / `GOOGLE_SHEET_LTL_TAB`). The **KEHE POs** tab is ignored.

From column A (**Order #**), rows are kept when the id is a B2B wholesale order: `B-…` or `#B-…` (case-insensitive). FBA ids and other references are skipped. Stored ids normalize to `#B-…` for display.

The table shows Order #, Ship, Land, transit time (Land minus Ship, in days), Carrier, BOL, PRO, Tracking, and Status. Only rows whose **Ship** date is within the last two months are listed. Sync Google Sheets on Sources so Ship, Land, BOL, and PRO are stored. The **Tracking** cell is the link when it is a URL. **PRO**, then **BOL**, is the tracking number when the Tracking cell is a URL or blank.

## Sync

On Sources, sync Shopify, ShipStation, and Google Sheets. ShipStation needs `SHIPSTATION_API_KEY` and `SHIPSTATION_API_SECRET`. The sheet needs `GOOGLE_SERVICE_ACCOUNT_JSON` and `GOOGLE_SHEET_LTL_ID`, shared to the service account.
