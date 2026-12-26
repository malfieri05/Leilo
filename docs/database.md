# Database

## Where it is

| | |
| --- | --- |
| Neon project | `ark-weston-db` (`quiet-wildflower-64243221`), org `org-wispy-mode-57757631` |
| Branch / endpoint | `main` (`br-holy-dew-bmoussid`), `ep-morning-pine-bmvu1cub`, 0.25 to 1 CU |
| Region / Postgres | AWS us-east-1 (Washington, D.C.), Postgres 18, database `neondb` |
| Billing | Vercel Marketplace, Neon Launch plan, on Weston's Vercel team `weston-ark` |
| Vercel connection | Resource `ark-weston-db` (`store_sG4rVbo7CaCGTzQy`) connected to `ark-platform-weston-version` for Production and Preview |

The Neon connection sets `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, the `PG*` and `POSTGRES_*` variables, `NEON_PROJECT_ID` and `NEON_AUTH_BASE_URL` in Vercel. Do not add these by hand. `NEON_AUTH_COOKIE_SECRET` and `CRON_SECRET` are added by hand (Production only).

`.env.local` in the main folder points at the test branch `agent1-goals`, not at this database (see "The main
folder's local database is a test branch" in `CLAUDE.md`). The `.neon` file in the repo root points at an unrelated project, so pass `--project-id quiet-wildflower-64243221` to `neonctl`.

## The old database

Until Dec 20, 2026 this site shared Michael's `leilo` Neon project (`plain-grass-49295853`, endpoint `ep-floral-band-bc6ejax5`) with his site, `leilo-dashboard`. This site no longer uses it. Never write to it, and never run this app or `ensureSchema` against it. It still serves Michael's site.

## Schema

The schema is in code (`src/lib/db/schema.ts`) and applied by `ensureSchema()` in `src/lib/db.ts` on the first request after a deploy. Bump `SCHEMA_STAMP` when you change it. Stamps are written only in production.

### Goals tables

- `goal_sections`, `goals`: what the Goals page shows. Archived and deleted rows stay, with a date.
- `goal_placements`: which sections show a goal. One goal can be in several.
- `goal_parents`: which goals add up to which, by set (channels, territories and so on).
- `goal_entries`: typed-in numbers with date and person, such as EBITDA.
- `goal_log`: every edit, with the values before and after. Undo reads it.
- `goal_prefs`: each person's view and closed sections.
- `goal_snapshots`: customer counts by territory (Retailer Map rule), saved when someone opens Goals and, on Dec 31 Chicago time, by the warm-up after each sync. Each day keeps its last count; nothing saves under a day after it ends. HubSpot Type has no history in ARK, so the Dec 31 count 2027 is measured from comes from here.
- The Goals seed (`src/lib/goals/seed.ts`) is inserted once, on the first schema run, and never overwrites a row. Changing `seed.ts` after the first deploy does nothing to a database that already has the goals: edit them on the page instead.

`src/config/goals.ts` and `src/lib/goals/seed.ts` add the first rows. A row already there is never changed or added back, so after that edits are made on the page.

### Find New Leads tables

- `lead_places`: open US store listings with area facts. The largest, about 165 MB.
- `lead_counties`: county names and religion shares.
- `lead_licenses`: active liquor licenses from five states.
- `lead_sources`: when each source was loaded, by whom, and the date of the data.
- `lead_reports`: saved reports, up to 100, gzipped.

Filled by hand, never by a sync: see `docs/lead-finder.md`.

## Syncs and crons

This site runs its own syncs. Cron jobs are in `vercel.json`:

- `/api/cron/hubspot`: 4 times a day
- `/api/cron/hubspot-activity`: 4 times a day
- `/api/cron/kehe-stock`: daily at 17:30 UTC (11:30 AM Central in winter, 12:30 PM in summer), after the daily KEHE report lands. It replaces the current stock table with the newest report and adds every unsaved report to `kehe_stock_history` A file that turns out to be the same KeHE pull under another name, or that cannot be read, is noted once in `kehe_stock_skipped_files` and skipped until it changes in Drive.

After each HubSpot sync slice, KEHE POs (#B- orders to KEHE) that are new or were saved again get their Notes and Is Canceled read from HubSpot (read only) into `kehe_po_details`, and any change to a PO's stage or line quantities adds a row to `kehe_po_changes`, so a cancelled or reduced line keeps the quantity KEHE had on order.

Each HubSpot sync also reads which companies have Self-Distribution set to Yes (read only) into `accounts.self_distribution`. Old Direct orders (#FL- and Airgoods numbers) that look like a sale ARK already has are saved at $0 and listed in `old_order_duplicates` with their real amount and lines, until an admin picks Keep or Exclude on Data issues.

Each cron route needs `CRON_SECRET`. Turn them on or off in the Vercel project under Observability, Schedules, Cron Jobs.

KEHE and DSD sales come from HubSpot orders. The old KEHE and DSD spreadsheet imports are not used and were not copied.

## HubSpot key

Since Dec 20, 2026 this site reads HubSpot with its own key: the HubSpot service key "ARK – Weston site" (ID `68081282`, under Development, Keys, Service Keys in HubSpot). HubSpot no longer creates legacy private apps, and service keys replaced them. Michael's site keeps its own key, "Leilo sales HQ" (`64806943`).

It is `HUBSPOT_ACCESS_TOKEN` in `.env.local` and in Vercel (Production and Preview, stored as a secret). Its scopes, all read-only:

- `crm.objects.`: `companies.read`, `contacts.read`, `contacts.sensitive.read` (`.v2`), `line_items.read`, `orders.read`, `owners.read`, `products.read`, `tickets.read`
- `crm.schemas.`: `companies.read`, `contacts.read`, `line_items.read`, `orders.read`, `tickets.read`
- `crm.lists.read`, `sales-email-read`, and `oauth` (added by HubSpot)

The app's code uses companies, contacts, orders, line items, tickets, owners and emails. Notes, calls, meetings and tasks are read under the contacts scope. The other scopes match the old key. Never add a write scope to this key: the three write actions use `HUBSPOT_ACTIVITY_WRITE_TOKEN` (see `CLAUDE.md`).

## How the new database was filled (Dec 20, 2026)

Nothing was copied from the old database except the sign-in users and the invite list (`access_emails`, 7 emails). Everything else was filled by running each sync once: SKU and promo files, Google Sheets, ARK Brain, SPINS, ZoomInfo, Shopify, HubSpot and HubSpot activity.

YTD HubSpot revenue (Jan 1 to Dec 20, 2026) matched the old database: $3,822,595 in total. KEHE ($1,143,255) and DSD ($1,151,810) matched to the dollar. Direct went from $1,524,487 to $1,527,530 because 7 orders the old database had as Unclassified are now classified as Direct.

Row counts that differ on purpose:

- Shopify order lines: 86,830 to 44,362. The old database held each line about twice.
- `raw_payloads`: 550,548 to 31,557. Old saved copies were not brought over.
- `spins_rows`: 47,408 to 15,818. The old database kept repeated syncs.
- KEHE and DSD spreadsheet orders (29,670 and 2,932) and their companies: not brought over.
- `hubspot_industry_lookup`: empty. Current code does not use it.
