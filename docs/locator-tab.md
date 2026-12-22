# Leilo locations (store locator)

The company **Leilo locations** Google Sheet is the master list of retail doors in ARK. Sync it with the Google service account on **Sources** (Google Sheets row).

```env
GOOGLE_SHEET_LOCATOR_ID=
GOOGLE_SHEET_LOCATOR_GID=
GOOGLE_SHEET_LOCATOR_TAB=
GOOGLE_SHEET_LOCATOR_PUBLISH_TAB=Find Us export
STORE_LOCATOR_ACTIVE_DAYS=180
```

Share the spreadsheet with the service account: **Viewer** for sync, **Editor** if you use **Publish to sheet** on the Store list tab.

## Master list vs consumer export

| Piece | What it does |
| ----- | -------------- |
| Master tab | Full door list from your sheet. Sync **imports** this into ARK (`/locator`, `/retailer-map`). |
| **Find Us export** tab | **Manual publish** from Store list: doors that had a **paid order in the last N days** on **any channel** (Direct, KEHE, DSD, UNFI). Default **N = 180** (ARK Brain). Point leilo.com Find Us at this tab or copy from it. |

We did **not** add scheduled auto-sync or auto-publish — run **Sources → Sync** when data should refresh, then **Publish** when the public list should update.

## Order matching

Doors are matched to accounts by store name or address. **Last order** on the map and store list uses the latest qualifying paid ship date across all ordering methods (same rules as Sales Overview health), not Shopify-only.

On **Retailer Map**, use **180d (Find Us)** on the order-activity control to preview the same window as publish.

## After sync

- **Store list** (`/locator`) shows all master rows, active count, and publish.
- **Retailer Map** plots rows with coordinates.

Until the first sync, the map may fall back to the older Closeby snapshot.