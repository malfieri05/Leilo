# Data ARK no longer uses

Checked Dec 24, 2026 against commit `367c5b9` and a copy of the production database made that day at 18:12 UTC. Nothing was changed.

## Short version

1. **Shopify is the main leftover.** It was loaded once, on Dec 20, 2026, and no scheduled job refreshes it. It holds 15,621 orders and about 67 MB of the 99 MB table of original copies. The whole database is 321 MB.
2. **11,342 of the 11,416 paid Shopify orders are also in HubSpot** under the same order number. The sales pages count HubSpot only, so they are not doubled.
3. **Three live pages still show Shopify rows:** Finance (retailer picker), Lead Gen (prospect preview) and Order Tracking (samples, POS). In Finance and Lead Gen this looks like a mistake. Fix those pages before deleting any Shopify data.
4. **Some "Shopify" labels are wrong.** The Retailer Map door card says "Last 12 months · Shopify", but the numbers are HubSpot.
5. **Several things can go now with no effect on any page:** three tables nobody reads, 11 dead code files, four pages of made-up sample data and the old KEHE and DSD spreadsheet import code.

Sizes are as measured in the database. I have no billing figures, so there are no dollar costs here. Space matters less than it did: the old 688 MB of original copies stayed behind in the old database.

## Flagged items, safest to remove first

### Safe to remove

| # | Item | Evidence it is unused | What depends on it | Risk | Space | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Tables `lead_scrape_runs`, `hubspot_industry_lookup` | 0 rows. No code outside the table definitions names them | Nothing | None | Under 0.1 MB | Remove |
| 2 | 11 dead code files (listed below) | No page reaches them. Two are imported by a test only | Tests `account-place.test.ts`, `revenue-classification.test.ts` | Very low. Move or trim the two tests | 659 lines | Remove |
| 3 | Sample-data pages `/pipeline`, `/team`, `/products`, `/territories`, and `src/lib/mock-data.ts` | Not in the sidebar and nothing links to them. They show invented numbers | Title entries in `page-meta.ts` | Very low. Anyone who opens the address sees fake figures marked as sample data | Small | Remove |
| 4 | Old KEHE sales sheet reader (`pullKeheSalesFromGoogleSheet`, `keheSalesSheetConfigured`) and `GOOGLE_SHEET_KEHE_SALES_ID` / `_GID` / `_TAB` | Nothing calls the functions. No KEHE spreadsheet orders in the database | Nothing. The stock sheet fallback in the same file is separate | Very low | Small | Remove |
| 5 | DSD Drive import (`syncDsdFromDrive`, `connectors/dsd-drive.ts`, `dsd/dsd-connection.ts`) and `GOOGLE_DRIVE_DSD_REPORTS_FOLDER_ID` | The function is never called. DSD has never synced here. DSD sales come from HubSpot `#DSD-` orders | A test, and a "is it connected" check in `run.ts` | Low | Small | Remove |
| 6 | Table `account_channel_rollups` | Rebuilt on every HubSpot sync, 9,485 rows, but no page or loader reads it. It also mixes Shopify in | The write step in `rebuild-read-models.ts` | Low. Remove the write step with the table | 2.2 MB, and one full rewrite per sync | Remove |
| 7 | Table `hubspot_sync_state` | Replaced by `hubspot_sync_lanes`. Last written Dec 21, 2026. Read only if a lane has no saved place, and all 3 lanes have one | `hubspot-sync-run.ts` fallback | Low. Remove the fallback with the table | 1 row | Remove |
| 8 | `docs/raw-payloads-cleanup.md`, `scripts/raw-payloads-cleanup.mjs` | Written for the old shared database. Its row counts do not match this one | Nothing | None for this site. Do not run it here | 335-line script | Remove |
| 9 | Unused local settings: `GOOGLE_DRIVE_BRAND_POS_ID`, `GOOGLE_DRIVE_BRAND_ASSETS_ID`, `GOOGLE_DRIVE_BRAND_KIT_ZIP_ID`, `HEYREACH_WEBHOOK_URL` | No code reads them | Nothing found | Low. I could only see the local file, not Vercel | None | Remove |
| 10 | Unused exports in live files, for example `readCallOutcomes`, `accountCounts`, `loadEnrichmentStats`, `readModelsReady`, `loadAccountLastShipIndex` | No other file imports them | A few are used inside their own file or by tests | Low. Check each one | Small | Remove when next editing the file |

The dead files in item 2:

- `src/components/`: `direct-revenue-track.tsx`, `revenue-tree-method-card.tsx`, `sales-channel-scope.tsx`, `sales-charts.tsx`, `scaffold-page.tsx`, `source-revenue.tsx`
- `src/lib/dsd/`: `territory-seeds.ts`, `us-state-centroids.ts`
- `src/lib/sources/`: `industry-label.ts`, `orders.ts`, `revenue.ts`

### Remove only after a page is fixed

| # | Item | Evidence it is old | What still depends on it | Risk | Space | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 11 | Original copies of Shopify orders in `raw_payloads` | 15,621 rows, all from Dec 20, 2026 | Order Tracking samples reads the shipping company name from it. 115 sample orders in the last two months match | Low. That one column goes blank | About 67 MB, a fifth of the database | Remove after item 12 |
| 12 | Shopify orders, their lines and accounts | One sync, Dec 20, 2026. 15,621 orders, 44,362 lines, 3,232 accounts, 558 rows in `account_commerce`, 3,232 map positions | Finance picker, Lead Gen prospects, Order Tracking, `/accounts/enrichment?view=raw`. No HubSpot order or HubSpot account points to a Shopify account | Medium. Deleting an account also deletes its map position and summary rows, and orders must go first | About 8 MB of rows, plus indexes | **Your decision** (question 1) |
| 13 | Shopify connection: `connectors/shopify.ts`, `SHOPIFY_SHOP`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` | No scheduled job. Runs only from Sync on Data Sources | Same as item 12 | Medium. While it stays, one click on Sync puts all of the Shopify data back | None | Remove with item 12 |
| 14 | `/accounts/enrichment` | Not in the sidebar, nothing links to it. Titles say Shopify, but the main list is HubSpot | Page export, cache refresh calls | Low | Small | Remove, unless you use it |
| 15 | `src/lib/leilo-stores.json` | Old store list from the previous store locator | Retailer Map and Store List. All 2,200 sheet rows have no coordinates, so map positions come from this file, and stores missing from it are left off | **High.** Removing it empties the map | 356 KB | Keep until the map gets positions elsewhere |

### Needs your decision

| # | Item | Evidence | What depends on it | Risk of removing | Recommendation |
| --- | --- | --- | --- | --- | --- |
| 16 | File inbox uploads for KEHE sales, UNFI sales, DSD and Encompass on Data Sources | 0 orders came from any of them here | Keep the KEHE Stock Status upload, which is a working backup | Low. Leaving it is riskier: an upload would create orders outside HubSpot | Remove the four sales uploads |
| 17 | ShipStation: connector, `SHIPSTATION_API_KEY`, `SHIPSTATION_API_SECRET` | Never synced, 0 shipments, no local keys | Order Tracking POS panel, always empty without it. Tracking columns in the samples panel | Low | Connect it or remove the POS panel |
| 18 | Locations sheet (`store_locator_doors`) | 2,200 stores, last read Dec 20, 2026, only by a manual sync. "Last updated" is blank in every row, and 885 rows have no channel | Store List, Retailer Map, Lead Gen, the publish button | High while the Retailer Map uses it | Keep, and decide who owns it (question 2) |
| 19 | Lead Gen competitor store search | Looks for the competitor name in the sheet's channel column. That column holds store types, so 0 stores match any of the 4 competitors | Table `lead_competitors` | Low | Remove or feed it real data |
| 20 | Symbo calls: `symbo_webhook_events`, `SYMBO_*` | 0 events ever received | Lead Gen calls panel, always empty | Low | Finish connecting or remove |
| 21 | HeyReach replies: `heyreach_webhook_events`, `HEYREACH_WEBHOOK_SECRET` | 0 events ever received | The replies list. Campaign numbers come straight from HeyReach and are separate | Low | Finish connecting or remove the replies part |
| 22 | ZoomInfo: 65 prospects, `ZOOMINFO_*` | One sync, Dec 20, 2026 | Lead Gen prospect preview | Low | Keep only if you will sync it again |
| 23 | SPINS online feed settings: `SPINS_API_KEY`, `SPINS_API_URL` | Not set locally. The page uses files from Drive | SPINS page fallback | Low | Remove unless you plan to buy the feed |
| 24 | `/reference/business-structure` and the `mermaid` package | Nothing links to the page. It is the only user of `mermaid` | Nothing | Low | Remove. The text also describes the old Shopify and Encompass flow |

### Columns

These are saved but never read by a page:

| Table | Columns | Recommendation |
| --- | --- | --- |
| `order_lines` | `cases_ordered`, `cases_shipped` (27,172 filled in). They hold KEHE dollars, not cases. Fill rate reads `orders.product_ordered` and `orders.product_shipped` | Remove. The name misleads |
| `kehe_inventory_snapshots` | `vendor_case_pack` | Keep. The stock gap report needs it |
| `orders` | `shipping_cost`, `dsd_partner_company_id` | Keep. Cheap, and they come from HubSpot |
| `store_locator_doors` | `payload` never read. `lat`, `lng`, `last_updated`, `industry_type` empty in every row | Decide with item 18 |
| `sku_catalog` | `item_number`, `supplement_facts_url` empty in every row | Keep. The price list may fill them |
| `spins_rows` | `geography`, `rank` empty in every row | Keep. They cost almost nothing |
| `accounts` | `lat`, `lng`, `geocode_query`, filled for 31 accounts. Still used by the DSD Map and Distributors | Keep. Other accounts use `location_geocodes` |

## Pages that still show old-source data

| Page | Section | What it shows | What is wrong |
| --- | --- | --- | --- |
| Finance (`/finance`) | Grocery ROI retailer picker | Orders from every source | No HubSpot filter. For all regions, 8 of the top 200 accounts are Shopify copies ($78,084 lifetime). 7 names appear in both sources, so those retailers can be listed twice. The amounts per row are not added together |
| Lead Gen (`/lead-gen`) | Preview synced prospects | Accounts with a blank or Prospect type, from every source | 3,232 of 9,942 are Shopify accounts, and 15 of the 50 shown. The text says HubSpot and ZoomInfo. 1,867 of all Shopify accounts share a name with a HubSpot account |
| Order Tracking (`/order-tracking`) | Sample tracking | Shopify orders tagged sample, last two months | Frozen at Dec 20. The newest order shipped Dec 18. HubSpot has 201 sample-tagged orders over the same dates against 115 from Shopify, so HubSpot could replace it |
| Order Tracking | POS and merch | Shopify orders joined to ShipStation | Always empty |
| Order Tracking | LTL | Google sheet, 942 shipments | Last read Dec 20. 43 are still marked in transit |
| Retailer Map (`/retailer-map`) | Pins | Locations sheet from Dec 20, positions from the old store file | Stores without an old position are missing |
| Store List (`/locator`) | Whole page | Locations sheet from Dec 20 | Refreshes only by hand |
| `/accounts/enrichment?view=raw` | All synced accounts | Shopify, ZoomInfo and HubSpot rows together | Not linked from anywhere |

These say Shopify but show HubSpot data. Only the words need to change:

- Retailer Map door card: "Last 12 months · Shopify" and "No synced Shopify revenue for this door yet" (`door-detail-card.tsx:62` and `:72`).
- Retailer Map filter hint: "Sync Shopify on Sources to enable activity filters" (`store-map.tsx:102`).
- `/accounts/enrichment`: "Retail accounts (Shopify + HubSpot)", "All Shopify retailers", "Enriched Shopify view".
- Finance empty message: "Sync Shopify and HubSpot on Sources" (`finance-view.tsx:59`).

Agent 1 is working on the Retailer Map now, so the first two belong in that work.

## Suggested order of work

1. Add the HubSpot filter to the Finance picker, limit Lead Gen prospects to HubSpot and ZoomInfo, and fix the wrong labels.
2. Move sample tracking to HubSpot orders. Check first that HubSpot has the shipping company.
3. Remove items 1 to 10.
4. Remove the Shopify connection first, then its original copies, orders and accounts. Take a Neon backup branch before deleting.

## Questions for you

1. Is HubSpot now the full record for direct orders? Of 11,416 paid Shopify orders, 74 (about $34,000) have no HubSpot order with the same number. If you want to check those first, keep the Shopify rows until then.
2. Is the Google locations sheet still kept up to date, or should the Retailer Map use HubSpot locations?
3. Will ShipStation, Symbo and HeyReach replies be connected? If not, their empty panels can go.

## Full inventory

### Sources and syncs

| Source | Last run | How it runs | Still used |
| --- | --- | --- | --- |
| HubSpot companies, contacts, orders, tickets | Dec 24, 17:00 UTC (113 runs) | 4 times a day | Yes, almost every page |
| HubSpot activity | Dec 24 | 4 times a day | Yes, My Accounts and location pages |
| KEHE stock file | Dec 23, 12:00 UTC (3 runs) | Odd days of the month | Yes, Stock Status and the KEHE distributor page |
| SKU crosswalk sheet | With the HubSpot and Google Sheets syncs | Automatic | Yes, PODs and SKU names |
| Google Sheets (LTL, locations) | Dec 20 | By hand | Yes, but out of date |
| Promo calendar | Dec 20 | By hand | Yes, Promo Calendar |
| SKU price list | Dec 20 | By hand | Yes, SKU Info |
| SPINS files | Dec 20 (7 runs) | By hand | Yes, SPINS page |
| ARK Brain document | Dec 20 | By hand | Yes, one saved copy |
| ZoomInfo | Dec 20 | By hand | Lead Gen preview only |
| Shopify | Dec 20 | By hand | See above |
| ShipStation, UNFI, DSD, Encompass files | Never | By hand | No |

Scheduled jobs in `vercel.json`: `hubspot`, `hubspot-activity`, `kehe-stock`, and `warm-sales` every 2 minutes. All four are in use.

### Tables

| Table | Rows | MB | Used |
| --- | --- | --- | --- |
| `raw_payloads` | 31,771 | 99.5 | Partly. Shopify 67 MB, SPINS 17 MB, everything else under 1 MB. Pages read the SPINS file name, the KEHE stock file name and link, and the Shopify shipping company |
| `order_lines` | 178,992 | 53.0 | Yes. 44,362 are Shopify |
| `orders` | 67,673 | 40.9 | Yes. 52,052 HubSpot, 15,621 Shopify |
| `hubspot_activities`, `hubspot_activity_companies` | 47,993 and 56,627 | 48.6 | Yes |
| `spins_rows` | 15,818 | 18.1 | Yes, SPINS page |
| `accounts` | 14,930 | 14.1 | Yes. 11,633 HubSpot, 3,232 Shopify, 65 ZoomInfo |
| `hubspot_tickets`, `hubspot_ticket_pipelines` | 10,703 tickets | 13.3 | Yes, Customer Service |
| `hubspot_company_lookup` | 22,919 | 6.8 | Yes, industry and type |
| `account_commerce` | 7,916 | 4.2 | Yes, Retailer Map |
| `location_geocodes` | 8,590 | 2.5 | Yes. 3,232 belong to Shopify accounts |
| `hubspot_contacts`, `hubspot_company_contacts` | 6,146 and 4,110 | 4.0 | Yes |
| `account_channel_rollups` | 9,485 | 2.2 | **No** |
| `store_locator_doors` | 2,200 | 1.7 | Yes, old data |
| `shipments` | 942 | 0.5 | Yes, LTL panel |
| `sku_crosswalk_lines`, `sku_crosswalk_skus`, `sku_catalog` | 528, 38, 15 | Small | Yes |
| `kehe_inventory_snapshots` | 104 | Small | Yes, latest report only |
| `promo_events`, `promo_calendar_snapshots`, `ark_brain_snapshots` | 108, 1, 1 | Small | Yes |
| `sync_runs`, `source_connections`, `hubspot_sync_lanes`, `data_generation`, `schema_stamps` | 129, 14, 3, 1, 8 | Small | Yes, running the syncs |
| `hubspot_reference` | 11 | Small | Yes. Holds owners only. `CLAUDE.md` says call outcomes too, but none are stored |
| `product_fit_*`, `access_emails`, `activity_summaries` | 10, 8, 1 | Small | Yes |
| `user_bookmarks`, `my_accounts_hidden`, `order_arrivals`, `access_log` | 0 | Small | Yes, newer features with nothing saved yet |
| `lead_competitors` | 4 | Small | Yes, see item 19 |
| `heyreach_webhook_events`, `symbo_webhook_events` | 0 | Small | Read, but always empty |
| `hubspot_sync_state` | 1 | Small | **Fallback only** |
| `lead_scrape_runs`, `hubspot_industry_lookup` | 0 | Small | **No** |
| `neon_auth.*` | Not reviewed | Small | Yes, sign-in |

### Environment variables

"In use" means live code reads the variable. Many have a default in the code and work without being set.

| Group | Status |
| --- | --- |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_AUTH_*`, `CRON_SECRET`, `DATA_ISSUES_API_TOKEN`, `RESEND_API_KEY`, `EMAIL_FROM` | In use. `DATA_ISSUES_API_TOKEN` is listed twice in `.env.example` |
| `HUBSPOT_ACCESS_TOKEN`, `HUBSPOT_ACTIVITY_WRITE_TOKEN`, `HUBSPOT_ORDER_SEARCH_DELAY_MS`, `HUBSPOT_TICKET_*` | In use |
| `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_DOC_ARK_BRAIN_ID`, `GOOGLE_GENERATIVE_AI_API_KEY`, `AI_SUMMARIES_AUTO` | In use |
| `GOOGLE_SHEET_LTL_*`, `_LOCATOR_*`, `_PROMO_*`, `_SKU_ID`, `_SKU_CROSSWALK_ID`, `STORE_LOCATOR_ACTIVE_DAYS` | In use |
| `GOOGLE_DRIVE_KEHE_STOCK_FOLDER_ID`, `GOOGLE_SHEET_KEHE_STOCK_*` | In use. The sheet ones are a backup that is not set locally |
| `GOOGLE_DRIVE_SPINS_*` | In use |
| Links on Sales Assets, Finance and Promo pages: `GOOGLE_DRIVE_SELL_SHEETS_ID`, `_BRAND_KIT_2026_ID`, `_MARKETING_MATERIALS_ID`, `_COA_FOLDER_ID`, `_SUPPLEMENT_LABELS_ID`, `_SAMPLING_DEMOS_ID`, `_IVEE_OUTBOUND_FOLDER_ID`, `GOOGLE_SHEET_MASTER_PRODUCT_LIST_ID`, `_DISTRIBUTOR_SUMMARY_*`, `_PROMOTION_FORMS_*`, `_DSD_PROMOTION_TEMPLATE_*`, `_GROCERY_ROI_*`, `CANVA_BTB_FOLDER_URL` | In use |
| `HEYREACH_API_KEY`, `HEYREACH_INBOX_REPLY` | In use |
| `HEYREACH_WEBHOOK_SECRET`, `SYMBO_WEBHOOK_SECRET`, `SYMBO_USER_LABELS` | Read, but no events have arrived. The code also accepts the misspelled `SYMO_WEBHOOK_SECRET` |
| `ZOOMINFO_*` | Manual sync only |
| `SHOPIFY_*` | Manual sync only, item 13 |
| `SHIPSTATION_*`, `SPINS_API_*` | Not set locally, items 17 and 23 |
| `GOOGLE_SHEET_KEHE_SALES_*`, `GOOGLE_DRIVE_DSD_REPORTS_FOLDER_ID` | **Dead**, items 4 and 5 |
| `GOOGLE_DRIVE_BRAND_POS_ID`, `_BRAND_ASSETS_ID`, `_BRAND_KIT_ZIP_ID`, `HEYREACH_WEBHOOK_URL` | **Not read**, item 9 |
| `PG*`, most `POSTGRES_*`, `NEON_PROJECT_ID`, `VERCEL_OIDC_TOKEN` | Not read by the app. Neon and Vercel add them. Leave them |

### Pages

- **In the sidebar:** all of them load current data except the sections listed above. Greenspoon and Goals are placeholders with no data.
- **Not in the sidebar:** `/pipeline`, `/team`, `/products`, `/territories`, `/accounts/enrichment` and `/reference/business-structure` (items 3, 14, 24). Account, location and distributor detail pages are reached by links.
- **Old addresses that forward:** `/direct`, `/dsd`, `/kehe`, `/unfi`, `/map`. Keep them, because people may have them saved.

### Scripts, sample files and settings files

| Item | Status |
| --- | --- |
| `scripts/access.mjs`, `perf-live.mjs`, `perf-browser.js`, `snapshot/` | In use |
| `scripts/sync-ark-brain-doc.ts` | Run by hand to refresh `docs/ark-brain.md`. Keep |
| `scripts/pull-brand-assets.mjs` | One-time download, already done. Could go |
| `scripts/raw-payloads-cleanup.mjs` | Old database only, item 8 |
| `fixtures/hubspot-sku-map` | Included in the deployed site. Keep |
| Other files in `fixtures/` | Not checked one by one. Keep |
| `src/config/*` (partners, reps, reorder, SKU PODs, product fit, follow-up, new customers, sync schedule, users) | In use |

## What I could not check

- The settings on Vercel. "Not set locally" does not mean not set in production.
- Page visits. The database does not record them, so "nothing links to it" is about the code, not about who opens it.
- Whether anyone outside the app calls `/api/data-issues`. Treat it as in use.
