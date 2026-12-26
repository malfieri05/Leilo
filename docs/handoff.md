# Handoff

Last updated Dec 24, 2026. Read `CLAUDE.md` first: it holds the standing rules. This file holds the status and the report from the work so far.

## Database (moved Dec 20, 2026)

The site now uses its own Neon database, `ark-weston-db`, on Weston's Vercel team. The old database (Michael's `leilo` project, `ep-floral-band`) is no longer used by this site. It still serves Michael's site (`leilo-dashboard`). Setup, syncs, crons and how the data was refilled are in [`docs/database.md`](database.md).

## Phase status

The work is split into 7 phases. The owner (Weston) approves each one. **All 7 phases are done. Weston reviewed and approved Phases 3 to 7 on Dec 20, 2026, after the final UI pass.** After each phase, list the files changed, data that is missing, and anywhere the account/location definition was unclear.

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Audit, shared data layer, routes (`/accounts`, `/accounts/[id]`, `/locations/[id]`, `/distributors`, `/distributors/[id]`) | Done. Pages exist in a basic Phase 1 form. |
| 2 | `/accounts` directory: Accounts/Locations toggle, status tiles, filters, sortable and paginated tables, Columns menu, Export, dashboard tile relabeling, sidebar entries | Done. Approved by Weston on Dec 20, 2026. Committed (`feae893`) and pushed to both repos. |
| 3 | `/distributors` directory: type tiles, filters, full table | **Done. Reviewed and approved by Weston on Dec 20, 2026.** See "Phase 3" below. |
| 4 | Account detail page (full spec: KPI tiles, revenue chart, "How they buy", chain information, order history, SKUs) | **Done. Reviewed and approved by Weston on Dec 20, 2026.** See "Phase 4" below. |
| 5 | Location detail page (full spec) | **Done. Reviewed and approved by Weston on Dec 20, 2026.** See "Phase 5" below. |
| 6 | Distributor detail page (full spec: sales-to vs sales-through chart, territory map, retailers served) | **Done. Reviewed and approved by Weston on Dec 20, 2026.** See "Phase 6" below. |
| 7 | Connect everything: map popup links, name links everywhere, global search (Ctrl+K), back-button state | **Done. Reviewed and approved by Weston on Dec 20, 2026.** See "Phase 7" below. |

The full, word-for-word Phase 2 to 7 specs are in [`docs/phase-specs.md`](phase-specs.md).

Work done outside the phases, at Weston's request, is listed under "Done so far" below.

## Fixed: type error in `sales-overview.ts`

Fixed on Dec 20, 2026 with Weston's OK (commit `9d362a3`). `npx tsc --noEmit -p .` now reports no errors.

- **Cause:** TypeScript limited the `industries` list to the four names in `ACTIVE_DISTRIBUTOR_INDUSTRIES`, but the code also adds other HubSpot industry values to it. The error failed the Vercel build.
- **Fix:** `industries` is declared as `{ industry: string; count: number }[]`. Runtime behavior is unchanged.

## Done so far

### Speed round 2 (Dec 26, 2026)
Speed only: no number, label or design was meant to change (number snapshot: see `docs/perf/after.md`). Plan from
agent 2's audit (`docs/perf/speed-audit.md`, merged as `ae4c1ce`). Commits `4a068e5..` on top of `b08e6d0`:
- Browser pages no longer download the database driver or Node's crypto library (`4a068e5`; guarded by
  `src/lib/sources/client-imports.test.ts`). The sign-out library loads when the profile menu opens. The sidebar logo
  is a lossless WebP.
- Sales placeholders reserve each band's height (layout shift fix, `9563364`; check on live).
- DSD map points come from the new `place_geocodes` table, filled by the refresh job (one OpenStreetMap request a
  second, 20 s per run). Pages never call a geocoder. Right after the first deploy the table is empty until the first
  refresh (within 2 minutes): a DSD page opened in that window shows no metro circles until the next sync.
- `order_lines.line_name_key`: a stored generated column with the crosswalk key (added by the schema check, about 1 s).
  Changing `lineKeySql` needs the column dropped and re-added.
- Faster queries: velocity months in one pass, the cohort chart, and the industry lookup (no fallback branch;
  `hubspot_company_lookup` is rebuilt in one transaction).
- `src/lib/db.ts`: at most 16 queries at once per server, and identical reads running at the same time are sent once
  (never across a running write).
- Refresh job order: YTD pages, Accounts, Locations, Reorder Radar, New Customers, Distributors, search, DSD, then publish
  (about 42 s on 1 CU); then Goals, POD Gaps, Data Issues, Needs Attention, Stock Status, Chain Accounts, Retailer Map,
  Lead Gen, MTD, QTD, All time, regions. About 139 s in all.
- Lead Gen lists are in the shared cache; Customer Service tabs read only the board names.
- `account_channel_rollups` is no longer rebuilt (nothing reads it; the table is kept).
- Proposal only, not built: `docs/perf/daily-totals-proposal.md` (saved per-line facts for new custom ranges).

### Find New Leads (Dec 25, 2026, agent 2)
A panel at the top of Lead Gen that lists open stores not in HubSpot, by Industry Type and state. It runs only on a click.
The final scoring test (California C-stores) failed, so there is no score. Rules, sources, refresh and go-live steps:
`docs/lead-finder.md`. Merged into Weston-Branch on Dec 26 (`e7776b6`), with review fixes in `01694a9` and `74fd6df`:
each license goes to one listing (named first), customers at a license's address block it, strip-mall units stay
apart, and stores with no license found are listed apart instead of dropped. The store data adds about 179 MB
(545,521 listings, 36,788 licenses). Production needs one store data load after the deploy
(`npm run leads:refresh` with a separate env file; `--yes --host <endpoint>`).

### Revenue per customer and Avg store run rate (Dec 26, 2026)
"Average revenue per location" on Goals is now two goals: **Revenue per customer** (plan metric: revenue ÷ active
customers, goal $1,619, with a plan check tile: customers × it against the revenue goal, green within 1%) and **Avg
store run rate** (store health, the old number, +8%). The bridge between them: `docs/audits/revenue-per-location-bridge.md`.
Production already had its goals: the seed adds the new goal on the first load after the deploy (insert only), then
`scripts/goals/split-revenue-per-location.mts` renames the old goal only if its name is unchanged and orders the new
one before it, logged in the change history. Run it once, after the deploy, dry run first.

### Run rate and HubSpot customer Type (Dec 25, 2026)
One helper for average monthly revenue per location (`src/lib/run-rate.ts`, SQL in `src/lib/run-rate-sql.ts`): the last 12
full months ÷ 12 for locations 12+ months old, else revenue ÷ months since the first order; under 60 days is Too early and
left out of averages. Shown on account and location pages, the lists, Leaders, the industry table, the map popup, New
Customers and Reorder Radar ("Revenue at risk"). Velocity is per POD per week, each POD on its own clock. The Retailer Map,
Find Us and `activeCustomerCount` use the HubSpot company Type; Data issues lists "Customer type mismatch". Goals inputs:
`avgRevenuePerLocation` and `activeCustomerCount`. Report: `docs/audits/run-rate-report.md`.

### 2027 Goals merged and prepared for launch (Dec 25, 2026, agent 1)

Report: `docs/audits/goals-merge-report.md`. **Live:** this round and the run-rate round above were pushed together on
Dec 25, 2026 (`45e78b5`, `leilo` Weston-Branch and `origin` main).

- Production got the goals tables and the seed once, on the first load after the deploy: 138 goals, 62 sections,
  247 placements, 69 parent links, no duplicates. Direct sources: Airgoods $305K, RepRally $95K, Wholesale and other
  $1,550K ($1.95M).
- Live times: first load after the deploy 11.1 s (nothing cached yet); after the 17:00 UTC sync's warm-up, the first
  visit 0.22 s and every view 0.16 to 0.25 s.
- Quarterly targets entered by Weston's approval in Edit mode on the live page, annual goals unchanged: Tennessee
  $0, $16,667, $16,667, $16,666, North Carolina $0, $0, $15,000, $15,000, AM Spirits / Sandstrom $0 then $10,000
  a quarter, Noelke $0, $6,667, $6,667, $6,666. None shows a pace chip before its first target quarter.
- `.env.local` in this folder stays on the test branch `agent1-goals` (see `CLAUDE.md`).
- Distributors and sub-distributors by Industry Type (one list, `src/config/distributor-industries.ts`) are left out of
  the customer count (so also the Dec 31 saved count) and the average revenue per location (Weston, Dec 25, 2026).
  Their sales still count. Dec 25: customers 2,557 to 2,554 (California 747 to 744), average $1,278 to $1,274 a year.
  The overview's Customer type tiles and the Find Us count are separate and still include them.
- On Dec 31, open the live Goals page to confirm the customer count saved.

- Goals average revenue per location and customer counts come from the shared helpers (`avgRevenuePerLocation()`, `activeCustomerCounts()`).
- The warm-up builds Goals after each sync, deploy and new day. On Dec 31, Chicago time, it saves the customer count 2027 is measured from. The last save of Dec 31 wins.
- The seed only inserts. Changing `seed.ts` after the first deploy does nothing to a database that has the goals.
- Move `GOAL_YEAR` to 2028 before Dec 31, 2027.

### 2027 Goals (Dec 25, 2026, agent 2; merged up to `4a9cec8`)
`/goals` replaces the placeholder. Four views: Overall, Nationwide, Southeast, California. Source: `docs/goals-2027.md`,
with Weston's later decisions applied over it.
- **Where things are:** `src/lib/goals/` (`facts.ts` loads the numbers, `metrics.ts` names each metric and its tooltip,
  `pace.ts`, `retention.ts`, `evaluate.ts`, `store.ts` saves and undoes), `src/components/goals/`,
  `src/config/goals.ts`. Tables: `docs/database.md`.
- **Editing:** admins only (`GOAL_EDITOR_ROLES`). Every edit is logged and can be undone, last one first.
- **Two adapters to swap** in `src/lib/goals/adapters/`: `avg-revenue-per-location.ts` and `active-customer-count.ts`.
  Replace the function bodies and keep the names, inputs and outputs.
- **Retention** follows `docs/audits/retention-baseline.md`; a test checks it against a saved copy of that data.
- **Before Jan 1:** a customer count has to be saved on or near Dec 31. Opening Goals that day saves it.
- In development, `/goals?preview=2026-05-15` shows the page as if 2026 were the goal year.

### KEHE POs as the delivery record for weeks of supply (Dec 24, 2026)
KEHE POs are the `#B-` orders sold to KEHE in HubSpot (paid or cancelled, not samples or replacements). The HubSpot
sync now also reads each PO's Notes (`hs_order_note`, which names the DC, such as "DC55") and Is Canceled into
`kehe_po_details`, and logs every change to stage, cancellation or line quantities in `kehe_po_changes` (read only; the
step is skipped near the sync's time limit and picked up next time). POs with no DC, or a line with no stock report
UPC, are on Data issues as "KEHE PO entry". Config: `src/config/kehe-po.ts`.

`src/lib/supply/kehe-po-match.ts` matches KEHE's Quantity On PO in each stock report to the PO lines per DC × SKU:
which POs KEHE has booked (up to 4 days before the HubSpot date), which were delivered (a drop in On PO that adds up to
open lines on POs Leilo has shipped), cancelled, partly received, or not explained. Weeks of supply now take units
received from those matched deliveries; intervals the POs do not explain use the earlier logic and count as estimated.
Stock Status shows "Open KEHE POs" (expected arrival from each DC's measured lead times, Late past 6 weeks), a "Next
delivery expected" column with a "Runs out before PO arrives" flag, and "KEHE POs against the stock reports".

Dec 3 to 23: On PO matched the open HubSpot POs in 853 of 934 DC × SKU reports (most misses are KEHE booking a PO a day
or two off HubSpot's date; Dallas is the weakest at 65 of 88). 43 On PO drops: 42 matched a delivered PO, 0
cancellations, 1 unexplained. The method check for the week ending Dec 12 went from −20.0% to +0.9% against units
shipped to stores. HubSpot only shows a cancelled or reduced line as 0 now, so cancellations are known only from the
change log, which started Dec 24.

### Old-order duplicates, Retailer Map customer types (Dec 24, 2026, agent 2)
- **Possible duplicate old orders** are saved and flagged instead of dropped, at $0 until an admin picks Keep. New table
  `old_order_duplicates`. None is flagged today. Rules:
  `docs/hubspot-overview-segmentation.md`. The unused full HubSpot pull now builds its orders with the same code.
- **Retailer Map** has a customer type menu with five types. Key, At risk, New and Mature are on when it opens; Past is
  off and has its own orange pin. Counts, legend and export follow the filters (`type=`, `industry=`, `region=`,
  `ordered=` in the URL; the search box is not exported).
- **Self-distribution chains:** HubSpot's Self-Distribution property is synced (`accounts.self_distribution`). Every store
  of such a chain counts as active on the Retailer Map and the Find Us list: `docs/directory-definitions.md`.
- **Which types are listed on Find Us** is one rule, `src/config/store-locator.ts`. The map default uses it.
- **Find Us sheet compared with HubSpot**, nothing written: `docs/audits/find-us-locator.md`, with the changes, the
  proposed list and a plan for an approval page. Rows not in HubSpot are marked for review, never removed. `scripts/find-us-audit.mts` runs it again.

### Old Direct orders in the HubSpot sync (Dec 24, 2026, agent 2)
74 paid Direct orders were in HubSpot but never synced, because they are not named `#B-`: 54 `#FL-` orders from 2022
($26,441.12) and 20 Airgoods-numbered orders from 2023 ($7,557.60). The rule and the `#B-` double-count check are in
`src/lib/sources/hubspot-old-direct.ts` and `docs/hubspot-overview-segmentation.md`. They have their own sync lane,
`old_direct`, so the first sync after deploy reads them all once. No table changed. Direct goes from $297,818 to $324,260
in 2022 and from $982,816 to $990,374 in 2023; later years do not move. The first-order date changes for 27 locations, 4 of
which had no order in ARK before.

### My Accounts lists, sidebar, SKU Info (Dec 24, 2026, agent 2)
Backlog items 19 to 29 were added in the same round.

- **Hide from my lists:** "Remove from my list" on every My Accounts list except Top locations / Top accounts, with an optional reason. New table
  `my_accounts_hidden`, keyed by the signed-in email; no existing table changed. A location comes back on a paid order
  dated after the day it was hidden (Los Angeles dates), or on any paid order added to ARK after the hide, even one dated
  earlier (late KEHE / DSD reports). Arrival times are in the new table `order_arrivals`, which the sync writes only when
  it inserts a new order; orders saved before Dec 24, 2026 have no row and count as old. Hiding an account hides its locations too. Hides are read live
  and applied after the shared numbers load (`src/lib/reps/view.ts`), so they cannot reach another person or page. Tiles
  that count listed records leave them out and say "(n hidden)"; revenue, owned counts, PODs, activity and the all-reps
  table count everything. Model and tests: `src/lib/reps/hidden.ts`.
- **My Accounts:** Top locations / Top accounts under the header (`topRows` in `src/lib/reps/model.ts`); channel and DSD
  partner on every list; lifetime revenue sort on overdue and at-risk; the "no contact in 60+ days" tile is gone (its
  list and the all-reps column stay).
- **POD tiles:** `src/components/pod-moves-tile.tsx` colors only the net number. Only My Accounts uses it so far.
- **Accounts table:** Can PODs shows the number, with the products on hover. **Chain Accounts:** lists accounts with
  revenue this year; `?zero=1` adds the $0 ones.
- **Sidebar:** centered sign-in lockup, 9.5px labels, and Bookmarks in a flyout (`bookmarks-nav.tsx`) instead of an
  inline group. `/greenspoon` has three links to Greenspoon's Power BI, OneDrive and Google Drive.
- **ARK Brain** says what the doc is and links to it. The text still syncs for Ask ARK. **SKU Info** is one table;
  its columns are in `src/lib/sources/sku-table.ts`, shared with the export.

### Product Fit for POD Gaps (Dec 24, 2026)
Backlog item 18. POD Gaps counts a never-ordered product type (Can, Kava powder, Kava extract, Kava flakes) as a
"product opportunity" only where it fits the location's Industry Type. 767 active locations have one, against 2,537
with any never-ordered type before (snapshot day Dec 21). "Show all never-ordered types" on POD Gaps brings back
the old view.

- **Rules:** per Industry Type × product type, Always, Never or Auto. Auto is a fit when at least 15% of the
  Industry Type's active locations (paid order in the last 90 days) bought the type in the last 12 months, and the
  Industry Type has at least 10 active locations; both numbers are settings. A blank Industry Type uses Auto against
  all active locations. Starting rules: `src/config/product-fit.ts`. Math: `src/lib/product-fit/model.ts` (tests next to it).
- **Admin > Product Fit** (`/admin/product-fit`, admins only): a dropdown per cell that saves at once, adoption and
  flagged counts, settings, Reset to starting rules, Recalculate now, change log, CSV. New tables `product_fit_rules`,
  `product_fit_settings`, `product_fit_log`; no existing table changed.
- **When changes apply:** at the next sync (`applyFitAfterSync` in `sales-warm.ts`) or right away with Recalculate now.
  Pages read the applied rules through `appliedFitState` (its own cache tag, re-read every 30 seconds). The big POD
  Gaps query is cached per data version; only the small fit table is rebuilt when the rules change.
- **Distributors** (the distributor Industry Types New Customers leaves out) are no longer in POD Gaps. That removed 5
  locations; their Gaps panels say so.
- **Numbers:** every value outside POD Gaps matches the code from before (11 groups, about 4.4 million values). Inside
  POD Gaps, missing flavors, lost PODs and never-ordered types are unchanged for every location still listed.

### Quarters, POD Gaps, Bookmarks, weeks of supply, Goals (Dec 24, 2026)
Backlog items 14, 3, 13, 6 and the Goals placeholder for 12 (see `docs/backlog.md`). No existing number changed:
every value in the snapshot (8 groups, about 3.36 million values) matches the code from before, after each commit.
Timings are in `docs/perf/after.md` ("New pages").

- **Quarterly views:** QTD and Q1 to Q4 (with a year picker) in every Period filter. `range=q3&year=2025` in the URL.
  A past quarter compares with the same quarter a year earlier; the running quarter stops at today. Channel QTD views
  are preloaded after syncs. Code: `sales-overview-model.ts` (`quarterStart`, `periodSlug`), `sales-filters.tsx`.
- **POD Gaps** (`/pod-gaps`, under Accounts): missing flavors, never-ordered types (now product opportunities, see Product Fit above), lost PODs (90 days) per location;
  Gaps panels on account and location pages; "Gaps in your book" on My Accounts. Rules: `src/lib/pod-gaps/model.ts`
  (tests next to it). Retired SKUs never count, so a store that only bought retired flavors shows "never ordered" cans,
  the same as its POD count of 0. Cans with no flavor reported in the last 90 days make that type's flavors unknown.
- **Bookmarks:** star by every page title and in record drawers; sidebar group above My Accounts; admins pin Team
  bookmarks. Table `user_bookmarks` (new; no existing table changed). Every query is limited to the signed-in email
  or to team rows (admins only for changes). Code: `src/lib/bookmarks/`, `src/app/(dashboard)/bookmark-actions.ts`.
- **Weeks of supply** (top of Stock Status / Fill Rates, and under each flavor on the KEHE distributor page): KEHE on
  hand ÷ average weekly units shipped to stores over 8 weeks. KEHE only (no other distributor sends stock data), and
  per SKU across all KEHE warehouses (KEHE order lines don't name the warehouse). Code: `src/lib/supply/`.
- **Goals:** Finance is now a dropdown (Finance, Goals). `/goals` says "2027 goals coming soon." Content still open.

### Speed project (Dec 23, 2026)
Speed only: no number, label or design changed. Measurements and the budget are in `docs/perf/` (`baseline.md`,
`after.md`, `budget.md`); the rules for new features are in `CLAUDE.md` ("Speed rules for new features").

- **Data versions** (`src/lib/data-generation.ts`, table `data_generation`): every shared result is filed under a data
  version. A sync starts a new version; the refresh (`src/lib/sales-warm.ts`) loads the most-used views for it while
  pages keep showing the published one, then publishes it. Pages see a published version within about 30 seconds. A
  version still loading after 20 minutes is published anyway. The Sync button and file imports publish at once.
- **Refresh lease**: the refresh claims its deploy/day/version in `data_generation` (`warm_key`, `warm_started_at`,
  `warm_done`); a claim not finished within 6 minutes is taken over by the next 2-minute check.
- **Now cached**: Accounts, Locations, Distributors and their detail pages, Data issues, Needs attention gaps, Active
  Distributor counts, the header sync times. Not cached on purpose: Users (admin, live), bookmarks and My Accounts
  choices (private), Lead gen (live outside APIs), Locator (publishes).
- **Sign-in check**: a signed 5-minute access pass cookie replaces the database invite check on every click
  (`src/lib/auth/access-pass.ts`). A removed person loses access within 5 minutes. The Users page checks admin live.
- **No HubSpot on page loads**: owners and call outcomes are copied into `hubspot_reference` by the refresh (at most
  hourly; a partial owner list never replaces the saved one).
- **Smaller downloads**: logos 1.1 MB to 27 KB, the heading font preloaded, the state heat map without the Leaflet
  module, Locator rows drawn 100 at a time (`ScrollRows`). Vercel Speed Insights added (needs turning on in the Vercel
  dashboard), Fluid compute set in `vercel.json`.
- **Set aside**: summary tables for custom ranges and filters (Phase 4), a 15-minute incremental HubSpot sync and Neon
  setting changes (cost decisions for Weston).

### New Customers page (Dec 21, 2026)
`/new-customers`, under Accounts ▾ after Reorder Radar. No existing number or calculation changed.

- **Rules** (pure functions in `src/lib/new-customers/model.ts`, tested in `model.test.ts`):
  - Orders are the paid retailer orders every directory page counts (`hubspotRetailerPaidSql`, `RETAILER_CHANNEL_SQL`), dated by `ship_date` like the rest of the app. Only orders over $0 count, so a free sample is never a first order. Everything a location orders through one channel on one day is one order.
  - Distributors and sub-distributors are left out everywhere: the app's distributor names and company IDs (`excludeDistributorAccountSql`) plus the Industry Types in `src/config/new-customers.ts`.
  - **New customer:** a location (HubSpot company) whose first-ever paid order, in any channel, is in the window. It stays on the list for the whole window after it reorders. New stores of chains count.
  - **New to a channel:** a location with paid orders before the window in at least one channel whose first paid order in a different channel is in the window. A location is never on both lists.
  - Windows are 30, 60 or 90 days ending today (today counts as day 0). The tile compares with the same count for the window just before.
- **Page:** one-row header (30/60/90 `SlideToggle`, region, channel, owner, state, Industry Type, DSD partner, all in the URL), tiles, a 13-week chart stacked by channel (with a table view), both tables (sortable, CSV through `src/lib/export/new-customers-export.ts`), and a row drawer with the first order's line items and every order since (`loadNewCustomerOrdersAction`, read-only).
- **Data:** `loadNewCustomerSnapshot` in `src/lib/new-customers/load.ts`, shared cache (`SALES_REPORTS_TAG`), warmed after syncs and deploys (`src/lib/sales-warm.ts`). It holds the locations and accounts with a first order, overall or in a channel, in the last 180 days.
- **Elsewhere:** My Accounts has "New customers (30 days)" and "New to a channel (30 days)" tiles for the selected rep, linking to the page filtered to that rep. Account and location pages show "New customer" or "New to [channel]" for 90 days after the first order; a chain also shows how many of its locations are new. Ctrl+K search covers records, not pages, so nothing was added there.
- **Known:** some Direct orders have a marketplace-style number instead of `#B-` (for example `#JLAX7P4GSG684I`). The app already counts them as Direct paid orders, so this page does too. DSD lines reported as "Assorted Flavors (not reported)" show as "Can (flavors not reported)". UNFI has no orders in the data yet; the By channel tile shows UNFI only once it has a new customer.

### Users page (Dec 21, 2026)
Admin ▾ → Users (`/admin/users`), for admins only. Other people do not see it in the menu, get "Not authorized" at the URL, and every action checks again on the server. How it works is in [`auth.md`](auth.md).

- Lists everyone invited: email, name, admin, HubSpot owner, date added, last Google sign-in. Admins can invite, remove (with a confirm step), switch admin, pick the owner, and send or copy the invite. The last 50 changes show below.
- An admin cannot remove themselves or turn off their own admin, so there is always at least one. Each write locks the admin rows and checks this again.
- **Nothing was lost in the move.** Invites, admins and owner matches were already in `access_emails`. The one setting in code, `MY_ACCOUNTS_ADMINS` (by owner name), is gone; everyone it covered was already an admin in the table.
- **One kind of admin:** the My Accounts admins (Weston's three sign-ins, Michael, Ethan and Brian) can now also manage users.
- **Email is not set up.** The button copies the invite until `RESEND_API_KEY` and `EMAIL_FROM` exist. Use Resend for the Monday digest too.
- Files: `src/lib/users/`, `src/lib/auth/admin.ts`, `src/components/users/users-page.tsx`, `src/config/users.ts`.

### Map split into Retailer Map and DSD Map (Dec 21, 2026)
Navigation and labels only; no data changed.

- **Retailer Map** (`/retailer-map`) is the last item under Accounts. **DSD Map** (`/dsd-map`) is the last item under Distribution. Each has its own title, and a link to the other map replaces the old retail/DSD switch.
- **Old links:** `/map` redirects (`src/app/(dashboard)/map/route.ts`, rule in `oldMapHref`, `src/lib/nav.ts`). `view=retail` goes to the Retailer Map; `view=dsd` or no view goes to the DSD Map. Other parameters come along. A bare `/map` used to open the retail view, so an old bookmark of it now opens the DSD Map.
- **In-app links** go straight to the right page: "View on full map" on a distributor (DSD Map for active DSD partners, Retailer Map for the rest), "Full map" on Sales → DSD (DSD Map; it used to open the retail view), and the Store List link (Retailer Map).
- The maps themselves kept everything they had. One older bug is fixed in both (`store-map.tsx`, `dsd-territory-map.tsx`): coming back to a map with Back or a link drew it without pins or shading, on satellite even with Map selected. The DSD map data is still loaded ahead of time with the DSD sales page (`src/lib/sales-warm.ts`); the store list behind the Retailer Map is not in the shared cache, as before.

### Sidebar reorganized (Dec 21, 2026)
Navigation and labels only; no data or numbers changed. The sidebar is defined in one place, `sidebarNav` in `src/lib/nav.ts`, in this order:

1. My Accounts
2. Sales Overview ▾ (All Channels, Direct, DSD, KEHE, UNFI)
3. Accounts ▾ (All Accounts, Chain Accounts, Reorder Radar, New Customers, Retailer Map)
4. Distribution ▾ (Distributors, Stock Status / Fill Rates, DSD Map)
5. Lead Gen
6. Resources ▾ (Greenspoon, ARK Brain, SKU Info, SPINS, Promo Calendar, Sales Assets, Order Tracking, Customer Service)
7. Finance
8. Admin ▾ (Users for admins only, Data Sources, Store List, Needs Attention, Data Issues)

- Every dropdown works like Sales Overview: it opens when you are on one of its pages, the current page is highlighted, and the open or closed state of each dropdown is saved in the browser (`leilo-nav-groups`). A closed dropdown that holds the current page shows its name in blue. The collapsed rail shows every page as an icon, with a line between groups.
- Renamed pages, with new URLs. The old URL redirects to the new one and keeps its query string (`renamedRoutes` in `src/lib/nav.ts`, applied in `next.config.ts`):
  - Fill Rate → Stock Status / Fill Rates: `/fill-inventory` (and the older `/sales/fill-inventory`) → `/stock-status`
  - New Business → Lead Gen: `/leads` → `/lead-gen`
  - Marketing → Promo Calendar: `/promos` → `/promo-calendar`
  - Tracking → Order Tracking: `/tracking` → `/order-tracking`
- Competition → SPINS keeps its URL, `/spins`. Accounts is "All Accounts" in the menu and the breadcrumbs; the page title stays "Accounts".
- Title case for Store List, SKU Info, Needs Attention, Data Issues, Customer Service and Data Sources, in the menu and page titles.
- ARK Brain and SKU Info moved from Admin to Resources. Every invited user can open every page except Users.
- Where new work goes: weeks of supply goes on Stock Status / Fill Rates; the promo tracker goes on Promo Calendar (backlog items 6 and 7).

### Five fixes (Dec 21, 2026)
One commit each.

- **Hidden stores:** `excludeDistributorAccountSql` now finds LAD by its HubSpot company ID (from `src/config/dsd-partners.ts`) and the other distributors by name as before. Seven stores came back: Sprouts Philadelphia #850, #853, #854 and #855, Sprouts Holladay #604, Altered States Wellness Glade Parks and Aladdin Cafe. Store sales went up by exactly their orders: $9,414.83 YTD, 63 orders. Total revenue never left them out, so it did not change.
- **Syncs:** a page of 300 companies' contacts used to end the whole sync, so three scheduled syncs did one page each and never got back to orders. Orders, records (companies and tickets) and contacts now each keep their own place in `hubspot_sync_lanes` (`src/lib/sources/hubspot-sync-lanes.ts`). Every sync reads orders first. A finished pass is dated from when it began, not when it ended, so nothing changed in between is skipped. `hubspot_sync_state` is the old single cursor and is only read to seed the lanes.
- **Reorder Radar** leaves out past customers (180 days or more) unless you pick Past or All. The header shows both counts. The badges, list filters and My Accounts still count both.
- **Sync badge:** amber 15 minutes after a scheduled sync is missed, red after 24 hours or a failed sync. The schedule is in `src/config/sync-schedule.ts`, and a test keeps it the same as `vercel.json`.
- **My Accounts access:** `access_emails` has two new columns, `my_accounts_admin` and `hubspot_owner_id`, set with `scripts/access.mjs`. Emails are kept out of the code because both GitHub repositories are public. Admins now: Weston's three sign-ins, Michael, Ethan and Brian. An admin with no accounts of their own opens on every rep.

### Seven backlog items (Dec 21, 2026)
Seven items from [`backlog.md`](backlog.md), one commit each. No existing number or calculation changed: about 2.35 million values (every page total, list row, detail page and search result, by region and period) were compared with a snapshot taken before the first commit.

- **Reorder Radar** (`/reorder-radar`, `src/lib/reorder/`): locations with 3 or more paid orders whose days since the last order are more than 1.5x their median gap between orders. Past customers are hidden until you pick them in the filter. Account and location pages show an "Overdue to reorder" badge, and the Accounts and Locations lists have an Overdue filter.
- **My Accounts** (`/my-accounts`, `src/lib/reps/`): matches the signed-in email to a HubSpot owner. Admins can open any rep. Admins are set on Admin ▾ → Users. Someone with no HubSpot owner gets a note and sees all reps. The rows, with Unassigned, add up to the total.
- **Velocity** (`src/lib/pods/velocity*.ts`): revenue or units, divided by average active PODs, divided by weeks. Can, Kava powder, Kava extract and Kava flakes stay separate. It is on Sales overview, the four channel pages and the distributor list and pages.
- **Charts** (`src/lib/charts/`, `src/components/charts/`): new vs lost locations, POD growth, sales by state, and revenue by first-order quarter. They use store sales, not invoices to distributors, so they add up to less than Total revenue. The info tips say so.
- **Page heads** (`src/components/page-head.tsx`, `page-note.tsx`): title and filters share one row, and page explanations moved into the title's info tip. See `docs/ark-ui.md`.
- **Last-synced badge** (`src/components/sync-badge.tsx`, `src/lib/sync-status.ts`): amber when a scheduled HubSpot sync is missed, red after 24 hours or when the last one failed.
- **CSV on every table** (`src/components/table-csv.tsx`, `src/lib/export/table-csv.ts`): `Panel` adds the button by itself. It writes what is on screen. Lists split into pages export every row that matches the filters.

Reorder Radar, My Accounts, velocity and the charts are in the shared cache and in the pre-loading after syncs and deploys (`src/lib/sales-warm.ts`).

**Found along the way, not changed:**
- Kava flakes lines have no unit counts, and some Kava extract lines are missing them, so their unit velocity is blank or low.
- $26,909 of DSD can sales this year have no flavor, so they are left out of velocity.
- KEHE and DSD orders arrive one to two weeks late, which makes days since the last order look longer and the latest month's velocity look lower.
- Activities go back 12 months only.
- 3 orders this year ($446.88) have no state. Puerto Rico and the Virgin Islands are listed under the map.
- UNFI has no store orders, so its charts and velocity show empty states.

### Database speed fixes (Dec 21, 2026)
- **Parent accounts:** queries work out every chain parent once instead of calling `account_root_id()` for every order row. Any query that uses `accountRollupKeySql`, `accountRootSql` or `accountRootJoinSql` must start with `WITH ${accountRootsCte()}` (`src/lib/sources/account-hierarchy.ts`). Do not turn it into a joined table: that made Postgres pick much slower plans. The database function is still there, and both give the same parent for all 14,915 companies.
- **Distributor pages:** sales through, products and Kava extract / flakes PODs come from one query instead of three (`loadThrough` in `src/lib/directory/distributors.ts`), and a detail page reads its monthly sales and retailers served in one pass. The list went from about 2.5 to 1.2 s and a detail page from 4.0 to 2.5 s.
- **KEHE fill rate:** the database totals weeks and stores (`src/lib/sources/kehe-fill.ts`), so about 27,000 store-week rows no longer travel to the app. Chains, industries, territories, states, lowest stores and zero-week streaks are still built in `kehe-fill-model.ts`. The KEHE fill page went from about 6.2 to 2.6 s with nothing cached (All time: 8.6 to 3.2 s).

### Sales pages load ahead of time after each sync and deploy (Dec 20, 2026)
- `src/lib/sales-warm.ts` loads Sales overview, Direct, DSD, KEHE and UNFI (Nationwide, YTD and MTD), the DSD map and search's distributor and SKU lists into the shared cache. It calls the pages' own loaders with the same inputs, so no calculation is repeated or changed. It takes about 45 to 50 seconds.
- **After a sync:** each sync cron calls `warmAfterSync(startedAt)` right after `clearSalesReports()`. It runs in the same function, after the response. No new view starts later than 255 seconds in, so it stays under the 300-second limit.
- **After a deploy:** `/api/cron/warm-sales` runs every 2 minutes. It reads one saved marker and stops, without touching the database, unless the marker is gone. That happens after a deploy, the Sync button, a file import, a new day (Pacific or UTC) or a warm-up that did not finish.
- Other regions, periods and DSD partners, and the Account Details lists, still load on first visit.
- DSD and UNFI take their UTC day from `src/lib/sources/utc-today.ts`. Reading the clock directly in the page logged a Next.js prerender error.

### Shared cache for sales pages, the DSD map and search (Dec 20, 2026)
- These results use `"use cache: remote"`, which on Vercel is Runtime Cache, so all servers share one copy. Before, each server kept its own and repeat visits were as slow as first ones. Weston approved about $3 a month, paid from the Pro plan credit.
- **Clearing:** every cron (HubSpot, activity, KEHE stock), the Sync button and file imports clear the `sales-reports` tag when they finish, also after a failure. The SKU crosswalk refreshes inside the HubSpot and Google Sheets syncs, so it is covered. A new cron must call `clearSalesReports()` (`src/lib/sales-cache.ts`).
- **Limits:** a sync run from a local dev server writes to the same database but cannot clear the live cache. Live results also refresh in the background once they are an hour old. The first visit after a sync or a deploy still runs the queries for views that are not loaded ahead of time (see above).
- Results that failed to load are never saved: cached loaders must throw, not return blanks. Long lists are compressed (`src/lib/packed-json.ts`), because an entry can be at most 2 MB.
- `src/lib/sources/sales-cache.test.ts` checks that every cron clears the cache and every shared result carries the tag.

### Sales overview lists load when opened (Dec 20, 2026)
- The Account details Locations and Accounts lists, and the Tiered Direct rows, load when someone opens a list, opens a band or picks an industry. The page itself now sends about 460 KB instead of 5,800 KB. Totals, band headings and the industry filter still come with the page. No numbers changed.
- An open list reloads when the page numbers are recomputed (`listVersion`), so it always matches the totals above it.
- **Files:** `src/components/on-demand-list.tsx` (loader hook, loading and error states), `retention-winback.tsx`, `sales-tier-bands.tsx`, `sales-overview-view.tsx`, `sales-channel-body.tsx`, `src/app/(dashboard)/sales/actions.ts`, `src/lib/sources/sales-overview.ts`, `sales-overview-model.ts` (+ test).

### Final UI pass (Dec 20, 2026, style only, approved)
- No data, numbers, logic or routes changed. It covers the pages built since the Stage E restyle: the three directories, the account, location and distributor detail pages, the POD cards and drawers, PODs by flavor, global search, the map card, and Data issues.
- **Tooltips stay on the screen.** `src/components/floating-tip.tsx` draws the panel on top of the page and keeps it 12px inside every edge; it flips when there is no room. `InfoTip`, `HubSpotSyncInfoTip` and `SourceInfoLink` all use it, and they open on tap. The old workarounds on the detail pages and tiles are gone.
- **Tiles:** `.tile-grid` in `globals.css` shares label, number and note rows, so numbers line up when a label wraps. Phones get two columns.
- **Selects** with the `field` class draw their own chevron, and the multi-select filters look the same as the selects.
- **Record drawer:** wider, right-aligned numbers, sticky header row.
- **Phone header:** Menu, Search and Sync are icon buttons, so they no longer overlap. The info button on the filter bar no longer covers the pills.

### Four POD types and the DSD map card (Dec 20, 2026, before the final UI pass)
- **Drink-mix PODs are now Kava powder PODs** everywhere (tiles, drawers, list columns, detail pages, exports, tooltips, search, docs). Still the three drink-mix flavors, "of 3"; Weston confirmed bulk kava powder (Vanuatu 1kg/5kg) does not count. Product names such as "Drink Mix Berry – Single Stick" are unchanged, and the sheet's POD type value is still "Drink mix". The sticks format now reads "Kava powder sticks" (saved with the crosswalk; re-synced Dec 20).
- **New: Kava extract PODs and Kava flakes PODs**, 1 per location with a paid line whose crosswalk Product Type is Kava Extract / Kava Flakes, same period rules as the other PODs. An account or distributor shows how many of its locations bought it. Order everywhere: Can, Kava powder, Kava extract, Kava flakes. The four are never added together. Code: `PRODUCT_PODS` in `src/config/sku-pods.ts`, `productPodSql` in `src/lib/directory/sku-pods.ts`.
  - Sales overview "Points of distribution" and the four channel pages have two new cards right of Kava powder PODs; each opens a drawer by location (`extract-pods` / `flakes-pods` metrics, listing only the locations that bought it).
  - Accounts, Locations and Distributors lists have two new columns (shown by default, in the Columns menu, sortable, exported). Detail pages show four POD tiles. Leader tables, tier bands and global search show all four.
  - The distributor export now fills the Kava powder PODs column (it was blank before).
  - Numbers, Sep 1–Dec 19, all channels: Can 6,947 (1,902 locations) and Kava powder 349 (185) are unchanged; Kava extract 32 and Kava flakes 21 locations, all Direct. Each tile matches its drawer. Sprouts is unchanged (Can 5 of 6, YTD $624,063). Revenue is unchanged.
- **Fixed: Sales → DSD showed "An error occurred in the Server Components render"** (live since Phase 7, bc5123d). Phase 7 added an `id` column at the start of the top-accounts query (`topAccounts` in `src/lib/sources/channel-trends.ts`), but its `GROUP BY ..., 5` still pointed at column 5, which was now the postal code instead of the industry type. Postgres refused the query, so the whole DSD page failed. The Direct and UNFI pages run the same query, so they would have failed too; Vercel only logged DSD errors. It now groups by the industry expression itself, and `channel-trends.test.ts` fails if either leader query groups by a column number again.
- **DSD territory map card no longer moves the map.** Leaflet popups are replaced by a fixed panel (`src/components/map-card-panel.tsx`) in the map's top-left corner, right of the zoom buttons and clear of the Satellite/Map toggle (below the toggle on narrow maps). Hovering a territory or pin shows the card, clicking keeps it, × closes it, and long cards scroll inside it. On phone width it sits below the map. Same card text, including "View distributor" (opens in the app; Back brings the card back). Applied to the full map page, Sales → DSD and the distributor page's store pins. Clicking a partner in the side list still flies to its pin, as before.

### Browser review fixes for Phases 3 to 6 (Dec 20, 2026)
Weston reviewed Phases 3 to 6 against real data on the new database. The checklists passed. Five fixes, approved by Weston:
- **PODs from the SKU crosswalk.** "SKUs carried" is replaced by PODs: distinct can flavors carried out of six, from paid line items mapped through the SKU crosswalk Google Sheet (`GOOGLE_SHEET_SKU_CROSSWALK_ID`, synced with every HubSpot sync into `sku_crosswalk_skus` / `sku_crosswalk_lines`). The sync now saves each HubSpot line item name and pipeline on `order_lines` (`line_name`, `line_pipeline`), so variety packs count as their flavors. Formats and other products (powders, extract, flakes, shots, tinctures, capsules) show under the count; "Not carried" lists missing flavors and active formats and sticks, never retired items or samplers. Names not on the sheet are listed on Data issues as "Unmapped SKU line item". Revenue is unchanged. Full rule: `docs/directory-definitions.md`; code: `src/lib/directory/sku-pods.ts`, `src/config/sku-pods.ts`, `src/lib/sources/sku-crosswalk.ts`. The sheet must be shared with the service account as Viewer.
- **Can and Drink-mix PODs from the sheet (follow-up, same day).** The crosswalk sheet gained three columns, POD flavors, POD type and Status, and the app reads them instead of a hard-coded list. PODs are now two separate counts, Can PODs (of 6) and Drink-mix PODs (of 3), on the Accounts, Locations and Distributors lists and detail pages, and on Sales overview and the channel pages. Sales overview has a new "Points of distribution" pair of tiles under "Location snapshot"; the channel pages' "Total PODs" tile became the same pair and "PODs by SKU" became "PODs by flavor". Both tiles open a drawer by location. Stores whose only cans are "Assorted – Flavor Not Reported (DSD)" show "Carries cans (flavors not reported)". `GOOGLE_SHEET_SKU_CROSSWALK_ID` is set in Vercel Production.
- **Territory map** opens on the lower 48 when the territory or pins include Alaska, Hawaii or Puerto Rico (KEHE). Those pins are still on the map.
- **SKU drawer** no longer shows a SKU column, which repeated the product name.
- **Contacts with no name** show the email once instead of twice.
- **Territory text** under the distributor map shows three lines with "Show more" when it is long.

### Invite-only sign-in and HubSpot order links (Dec 20, 2026)
- **Guest access removed.** Only invited Google accounts can sign in. The invite list (`access_emails`) is checked on every request. See `docs/auth.md`.
- **HubSpot order links** in the record drawers now come from the `orders` table (`hubspot_object_id`, `hubspot_order_name`), not from saved raw HubSpot data, so they keep working after raw data is cleaned up. Checked on the new database: every row in the Direct, KEHE, DSD, KEHE sales-through and DSD sales-through drawers has a link.

### Phase 7: links, global search, Back button (done, approved Dec 20, 2026)
- **DSD map popup** has a "View distributor" link to `/distributors/[id]` (all 33 partners on the map have a page). It opens inside the app.
- **Names link to their page** in the drill-down drawers (and so in "Fix these" lists, which open the same drawer), Chain accounts card titles, KEHE fill rate tables and store history, Sales overview account lists, tier bands, and the top account / location leaders on the channel pages.
  - Link rule (`src/lib/directory/links.ts`, `src/lib/directory/company-links.ts`): a company whose HubSpot Type is an active, past or prospect distributor opens `/distributors/[id]`; any other company opens `/locations/[id]`. Account-level rows open `/accounts/[id]`, which sends a store to its root account.
  - Order rows in the drawer link the company column the same way.
- **Global search** sits in the page header on every page, and Ctrl+K / Cmd+K opens it. It searches accounts, locations, distributors and the crosswalk's Master SKUs. Results are grouped by type, each row is labeled Account, Location, Distributor or Master SKU, and arrow keys, Enter and Esc work. Each group shows 5 and links "See all N" to the full list filtered to the query.
  - Account, location and distributor rows show status, industry, state and Can PODs / Drink-mix PODs (X of 6 / X of 3). SKU rows show product type, sheet status, how many locations bought it in the last 90 days, and which Can or Drink-mix POD flavors it counts for.
  - It matches the same fields as the list searches (name; locations also by parent account and address; distributors also by territory), so a result's numbers match the lists.
  - Each search queries only what matches (Dec 21, 2026). It finds matching account and location names first, then works out status and PODs, with the lists' own SQL, for the few rows it shows. It takes about 0.3 to 1.1 s. The short distributor and Master SKU lists are still loaded whole; they are saved in the shared cache and loaded ahead of time after each sync and deploy. A repeated search comes from the cache until the next sync.
  - A SKU result opens `/skus?q=…` filtered to its pricelist line (the SKU page now reads `?q=`). Master SKUs with no single pricelist line (variety packs, shots, powders, retired packs) open the SKU page unfiltered and say "Not on the current pricelist".
- **Back button**: filters already in the URL (directory lists, sales pages) come back as before. Back now also reopens an open drill-down drawer (sales pages and account/location/distributor pages), the DSD map's search, selected partner, base layer and position, and the SKU page's filters. These are kept per URL in session storage (`src/lib/view-restore.ts`) and only come back on Back or Forward, not on a reload or a new visit.
- **Files:** `src/lib/search/` (model, index, cached loader, tests), `src/app/(dashboard)/search-action.ts`, `src/components/global-search.tsx`, `src/lib/view-restore.ts`, `src/lib/directory/links.ts` (+ test), `src/lib/directory/company-links.ts`, `src/lib/dsd-territory-map.ts`, `src/components/dsd-territory-map.tsx`, `src/app/globals.css`, `src/components/dashboard-shell.tsx`, `record-drawer.tsx`, `panel.tsx`, `chain-accounts-view.tsx`, `kehe-fill-section.tsx`, `sales-tier-bands.tsx`, `sales-overview-view.tsx`, `account-location-leaders.tsx`, `sales-metric-scope.tsx`, `directory/account-records.tsx`, `skus-view.tsx`, `skus/page.tsx`, `src/lib/metric-records-model.ts`, `src/lib/sources/metric-records.ts`, `channel-trends.ts`, `kehe-overview.ts`, `src/lib/directory/account-records.ts`, `distributor-records.ts`, `package.json` (search tests added to `npm test`).
- **Not built because data is missing:** chain rows grouped only by name (rollup key `chain:<name>`, no HubSpot parent company) have no account page, so they are not linked. Master SKUs with no pricelist line can't open a filtered SKU page.
- **Definition notes:** a distributor's page is chosen by HubSpot Type, not by the DSD config table, so a DSD partner whose Type is not a distributor type opens its location page. The search's "locations ordering" and status numbers are year to date nationwide, the same as the lists' default view.

### Phase 6: distributor detail page `/distributors/[id]` (done, approved Dec 20, 2026)
- Breadcrumb, tags (type, status), address, owner and first order date, the Region / Period bar, and KPI tiles: Sales to, Sales through, Accounts served, Locations served, PODs ("5 of 6" flavors), Last order, and Fill rate (only when there is data, so only KEHE).
- Every tile opens its records in the drawer. Fill rate opens the Stock Status / Fill Rates page. Without sales through, those tiles show a dash and "No sales through data provided".
- **Sales to vs sales through:** grouped monthly bars with a Chart / Table toggle, January to the end of the selected period.
- **Territory map:** territory shading in the style of the DSD coverage map, zoomed to the territory, with the distributor's pin and a pin for each served location. "View on full map" opens the DSD map for active DSD partners and the store map for everyone else.
- **Retailers served:** Accounts / Locations toggle, top 25 by sales through, and "See all" to `/accounts` filtered to this distributor. SKUs, contacts and activity sit beside it.
- **SKU wording fixed, number unchanged:** distributor SKUs always counted the last 12 months (see `docs/directory-definitions.md`), but the tile and tip said 90 days. They now say 12 months. The second number adds SKUs other retailers bought from any channel in that time.
- **Other fixes on this page:**
  - Retailers with no order in the selected period no longer appear in the served tables.
  - The monthly chart ignores orders dated after the selected period, so it adds up to the YTD tiles.
  - SKU revenue for a distributor with no sales through was a 12-month figure under a period heading. It now follows the period.
- **Not built, or limited, because of missing data:**
  - Served locations are pinned only when the weekly address match found them (`location_geocodes`). The card says how many of the total are pinned. At most 1,000 pins are read, largest first.
  - PODs vs authorized: the app has no authorized-SKU list, so "of 6" is the six can flavors, not authorized ones.
  - No "Broker" type. Nothing in the data marks one.
  - Add note: built, hidden until the write token exists.
- **Unclear or inconsistent:**
  - "Accounts served" uses the selected period. The "See all" list uses the Buys through filter, which covers the last 12 months, so it can be longer. The tip says so.
  - Region changes sales through, but not sales to.
  - Same-name HubSpot records share one page. Their orders are combined, but contacts, owner and address come from one record.
- Code: `src/components/directory/distributor-detail.tsx`, `distributor-panels.tsx`, `distributor-territory-map.tsx`, `src/components/analytics/grouped-bar-chart.tsx`, `src/lib/directory/distributor-view.ts`, `distributor-records.ts`, `distributors.ts`, `src/app/(dashboard)/distributor-records-action.ts`.
- Built without the live database, and checked with made-up rows as in Phases 4 and 5. On those rows every number on the `/distributors` list was the same before and after. **Still to check in the browser once the database is ready:**
  1. Open a DSD partner, KEHE, UNFI and a past distributor from `/distributors`. Tiles match the row in that table.
  2. Click every tile. Drawer counts and totals match the tile, and names in Accounts / Locations served open the right page.
  3. Open a distributor with no retailer orders. Three tiles show a dash, not zero.
  4. Fill rate shows for KEHE only, and matches the Stock Status / Fill Rates page it opens.
  5. The monthly bars add up to the two YTD tiles. Hover a month, and switch to Table.
  6. The map opens on the territory. Try one with whole states, one with counties and one with a metro area. The reset button returns to that view.
  7. Click a store pin. Its name opens the store, and the pinned count looks reasonable.
  8. "View on full map" opens the DSD map for a DSD partner.
  9. Retailers served: switch Accounts / Locations, then use "See all". The list is filtered to this distributor.
  10. SKUs carried is the same number on the tile, the card, the drawer and the `/distributors` table.
  11. Change Region and Period. Sales to stays the same when only the region changes.
  12. Contacts and activity load, and Open in HubSpot opens the right company.
  13. KEHE loads at a reasonable speed, and its Sales through drawer opens.
  14. The DSD coverage map, the Data issues page, and account and location tiles still work (shared code).
  15. Light mode, dark mode and a phone-width screen.

### Phase 5: location detail page `/locations/[id]` (done, approved Dec 20, 2026)
- Breadcrumb through the parent account, tags (industry, status, channels, DSD partner), address, owner and first order date, the Region / Period bar, KPI tiles, monthly revenue chart, a "Part of [account]" card, contacts, order history, SKUs and activity. A channel tag links to its distributor when there is one.
- It shares the chart, order, SKU and drawer parts with the account page. Revenue, order and SKU tiles open the drawer for this store only.
- **SKU card fixed:** the tile, card and drawer all use the 90-day rule, same as accounts. Older SKUs stay listed with a "Not carried" tag.
- **Fill rate is available per store for KEHE.** It uses the same orders and report weeks as the Stock Status / Fill Rates page, and the tile opens that page for the store. The tile is hidden when KEHE reported nothing for the store in the period.
- The "Part of" card is hidden for a store that is its own account.
- With a region selected, a store with no orders there says "No orders in this region", not "Never ordered".
- **Not built, because the data is not in the app:**
  - Store number: HubSpot only has `sprouts_store_number` (Sprouts stores), and it is not synced. Store names are shown as they are. Numbers are not guessed from them.
  - SKUs carried vs authorized: only `sprouts_authorized_skus` exists in HubSpot, not synced.
  - Add note: built, hidden until the write token exists.
- Code: `src/components/directory/location-detail.tsx`, `getLocation` in `src/lib/directory/detail.ts`, `fillStoreHref` in `src/lib/sales-channel.ts`.
- Built without the live database, and checked with made-up rows as in Phase 4. **Still to check in the browser after the Neon upgrade:**
  1. Open a chain store from the Locations table on `/accounts`. Tiles match its row in that table.
  2. The breadcrumb and the "Part of" card open the parent account, and its location count and penetration match the account page.
  3. Open a single store. There is no "Part of" card.
  4. Click every tile. Drawer rows belong to this store only, and their count and total match the tile.
  5. SKUs carried is the same number on the tile, the card and in the drawer.
  6. Open a KEHE store. Fill rate matches its weekly history on the Stock Status / Fill Rates page, which the tile opens. A store KEHE does not serve has no Fill rate tile.
  7. DSD, KEHE and UNFI tags open the right distributor.
  8. Change Region and Period. Tiles update, and a region the store is not in says "No orders in this region".
  9. Monthly chart: both years add up to the YTD tile and its comparison.
  10. Contacts and activity load, and Open in HubSpot opens the right company.
  11. Open an account page and click its tiles again (the drawer code is shared).
  12. Light mode, dark mode and a phone-width screen.

### Phase 4: account detail page `/accounts/[id]` (done, approved Dec 20, 2026)
- Header with tags, owner and first order date, the Region / Period bar, KPI tiles, monthly revenue chart, "How they buy", Locations with Chain information (multi-location accounts only), order history, SKUs, contacts and activity. A single store shows its address in the header and has no Locations section.
- **Every number tile opens the record drawer.** Revenue and order tiles load orders. The SKU and location tiles use rows already on the page, so they run no extra query. The drawer gained location and SKU lists; the dashboard lists are unchanged.
- **Tile labels follow the chosen period** ("YTD revenue" becomes "MTD revenue"). Region and period apply to the whole page, except that lifetime revenue and order history ignore the period and the chart always shows the calendar year.
- **Chart:** January to the current month. The last month stops on the same day in both years, so the year adds up to the YTD tile and its prior-year figure.
- **PODs** use the same 90-day rule as the tile. "Not carried" marks missing flavors and active formats and drink-mix sticks (see `docs/directory-definitions.md`).
- **"How they buy" links:** DSD partners match by company ID through `src/config/dsd-partners.ts`. KEHE and UNFI link to their company when there is exactly one active record, otherwise to the filtered distributor list. Distributor links now also work for the second record of a same-name pair.
- **Add note** appears in the header only when the write token exists. It is hidden today.
- **Not built, because the data is not in the app:**
  - Decision level: HubSpot has `chain_decision_level`, but the sync does not read it. Chains show a line that says so.
  - Chain status: HubSpot has `chain_status` (share of stores that ordered in the last 120 days), also not synced. Chain information shows our account status and the count of locations by status instead.
  - SKUs carried vs authorized: the only authorized list found in HubSpot is `sprouts_authorized_skus` (Sprouts stores only), not synced. The page shows carried only.
- **Unclear or inconsistent:**
  - Total locations can be higher than the rows listed when a region is chosen, because one uses the company's state and the other can also use the order's ship-to state. Penetration is capped at 100% for the same reason.
  - The SKU cards on the location and distributor pages did not match their tips. Fixed in Phases 5 and 6.
  - Info tips in card titles (the shared `Panel`) open to the right on every page, so on a phone they can run off the screen. The account page stops the sideways scroll this causes. Other pages are unchanged.
- Code: `src/components/directory/account-detail.tsx`, `account-sections.tsx`, `account-records.tsx`, `account-locations-table.tsx`, `src/lib/directory/account-view.ts`, `account-records.ts`, `src/app/(dashboard)/account-records-action.ts`.
- Built without the live database. The page queries ran against made-up rows in an in-memory Postgres, and the page was viewed with made-up rows in light, dark and phone width. **Still to check in the browser after the Neon upgrade:**
  1. Open a chain from `/accounts`. Tiles match its row in the directory table.
  2. Open a single store. Address is in the header, and there is no Locations section.
  3. Click every tile. Row counts and totals in the drawer match the tile. Search, sort and Download work.
  4. Change Region and Period. Tiles, "How they buy" and Locations all update.
  5. Monthly chart: this year and last year add up to the YTD tile and its comparison.
  6. "How they buy" links open the right distributor for a DSD, a KEHE and a UNFI account.
  7. Locations: every column sorts, "Show all" works, and names open `/locations/[id]`.
  8. SKUs: flavor dots, last ordered dates and "Not carried" tags look right for an account you know.
  9. Contacts and activity load, and Open in HubSpot opens the right company.
  10. Opening a chain store's own ID at `/accounts/[id]` goes to the chain.
  11. Sales Overview tiles still open their drawers with the right rows (the drawer code is shared).
  12. `/distributors/[id]` still opens, and a very large chain loads at a reasonable speed.
  13. Light mode, dark mode and a phone-width screen.

### Phase 3: `/distributors` directory (done, approved Dec 20, 2026)
- Type tiles (All, DSD partners, KEHE, UNFI, Other distributors, Past distributors), search by name or territory, filters (Type, State / territory, Status, Owner), removable chips, sortable and paginated table, Columns menu and Export. Sort, columns and page size are remembered in a `leilo-dir-distributors` cookie.
- Table columns follow the spec. "Sales through vs last year", "Fill rate" and "First order date" were on the Phase 1 page. They are now off by default in the Columns menu.
- **No Brokers tile.** The spec lists one, but no distributor data says which companies are brokers. "Other distributors" holds every company that is not a DSD partner, KEHE or UNFI.
- Type tiles count the chosen status (Active by default). The Past tile always counts past distributors of every type.
- The State / territory filter now also matches states known only from a named county or metro. It uses the company's own state when the territory names none.
- Blank accounts served, locations served and sales through mean no data. They sort last and export as blanks, not zeros.
- Code: `src/lib/directory/distributor-list.ts`, `src/components/directory/distributor-directory.tsx`, `distributor-toolbar.tsx`, `directory-table.tsx` (parts shared with `/accounts`), `src/lib/export/distributor-export.ts`.
- Built without querying the database, because Neon was at 4.5 of its 5 GB monthly transfer limit. **Still to check in the browser after the Neon upgrade:**
  1. `/distributors` loads. Heading, tile and row counts agree, and sales figures match the live site, which still runs the old page.
  2. Each tile opens a list with the same count, and clicking it again clears it.
  3. Search, Type, State / territory, Status, Owner, chips and Clear all work, including the browser back button.
  4. Every column sorts, with blanks last. Columns menu, rows per page and paging work and are remembered after a reload.
  5. Partners without sales-through data show a dash and "No sales through data provided".
  6. Distributor and "Open in HubSpot" links open the right records.
  7. Export and Copy link match the view on screen.
  8. `/accounts` at both levels still works: search, chips, sorting, paging and Columns (its table parts moved to a shared file).
  9. Data issues shows the same "no sales through" partners as before.
  10. Light mode, dark mode and a phone-width screen.

### Phase 2: `/accounts` directory and dashboard labels (done, approved Dec 20, 2026)
- `/accounts` has an Accounts / Locations toggle (`level` in the URL), status tiles, search, filters (Industry type, Buys through, State, Owner, Last order date range, Single vs Multi-location), removable chips, sortable and paginated tables, a Columns menu and Export. Sort, columns and page size are remembered in a `leilo-dir-{level}` cookie. The URL wins over the cookie.
- Sidebar has Accounts and Distributors (including the collapsed rail). `/locations/*` keeps Accounts lit. (Reorganized Dec 21, 2026: see "Sidebar reorganized" above.)
- Dashboard labels now say LOCATIONS where they count locations: Location snapshot tiles ("Lifetime locations", "Total customer locations", "Key locations" and so on), industry tables on Sales overview and the four channel pages, the cohort panel, record drawer titles, tooltips, and the DSD map popup ("Locations served (all time)"). No numbers changed.
- Code: `src/lib/directory/columns.ts`, `links.ts`, `src/components/directory/`, `src/lib/export/directory-export.ts`.
### Phase 1: audit, data layer, routes
- **Definitions kept as they were.** Location = the HubSpot company an order is attached to. Account = the rollup of a chain or single store. A parent that orders counts as a location. Account status = the best status among its locations (Key, Mature, New, At Risk, Past Customer), not the HubSpot Type. Full definitions are in `docs/directory-definitions.md`.
- **Data layer:** `src/lib/directory/` has `getAccounts`, `getAccount`, `getLocations`, `getLocation`, `getDistributors`, `getDistributor`. Each returns a `Loaded<T>`.
- **Industry Type** is looked up by HubSpot company ID, not name. It always uses the custom `industry_type` property.
- **Past Customer double count** on the dashboard Location snapshot is fixed so each location counts once.
- **Chain-name-only stores** show a "No parent record" badge. The 24 are in `docs/chain-name-only-companies.csv`. No routing was built for them.
- **Fill rate** shows "Not tracked" where there is no data (everything except KEHE).
- **Distributors:** "Onboarding date" became "First order date" (first paid order to the distributor). The Brokers tile was removed. Prospect distributors are included with Active and Past.
- **Tooltips** explain the KEHE directory count, penetration cap, "Locations ordering", "SKUs carried" and account status.
- **Geocoding** uses the US Census batch geocoder and stores results in our own table (`location_geocodes`), never in HubSpot. It runs on sync for new or changed addresses. Failed matches show on the Data issues page. A low-quality (approximate) match is kept as its own separate issue.
- **Data issues page** (`/admin/data-issues`): report-only, grouped by expected owner. Owners and properties are in `src/lib/data-issues/config.ts`. Each list has CSV download and read-only JSON at `/api/data-issues`. See `docs/data-issues.md`.

### DSD partner matching
- **Fixed table:** DSD orders are matched to distributors by HubSpot company ID through `src/config/dsd-partners.ts` (14 partners). Never by name text.
- **How an order is credited:** by its `dsd_partner` label or its `hs_source_store`, falling back to the other if one is blank. The company-level `dsd_distributor` dropdown uses the same table ("James Mullen" is Mission Sales).
- **Unknown labels** go to the Data issues list "DSD orders with an unknown partner label" (owner: DSD weekly scheduled task). The app does not guess.
- **Check results:** all 9,207 stamped orders resolved to a configured partner. Mission Sales/James Mullen has 22 orders. Every other partner's numbers are unchanged.
- **SMNR rollup:** SMNR's own record is a child of INFD, so it rolls up into INFD. INFD sales-through went from $117,147.72 to $191,794.16. To undo it, delete `childCompanyIds` for that entry in the config.
- **"No sales through data provided"** on Austin Wholesale Supply and Botanical Channel is expected, not an error.

### Activity, contacts, AI summary, follow-up alerts (read side)
- **Activity sync** is read-only: the last 12 months of notes, calls, emails, meetings and tasks, newest first, with HubSpot links. It runs from the cron route `/api/cron/hubspot-activity` (4 times a day in `vercel.json`). Chain accounts include parent and location activity, labeled by location.
- **Emails sync since Dec 20, 2026,** through the site's own HubSpot key (`sales-email-read`, see `docs/database.md`). The first full run linked 21,630 emails from the last 12 months, alongside 17,809 calls, 6,909 tasks, 1,114 notes and 109 meetings. Emails count as contact and outreach in the sales follow-up alerts.
- **Contacts:** up to 3 per company, with title, email and phone.
- **AI summary:** Google Gemini `gemini-3.5-flash-lite` through `@ai-sdk/google`, key `GOOGLE_GENERATIVE_AI_API_KEY`, server-side only. It is cached in our database and never written to HubSpot. About $0.0003 per summary, roughly $1.80 for a full backfill and $1 to $3 a month steady. Auto-generation is off (`AI_SUMMARIES_AUTO` unset). Summaries are generated when a user clicks Generate or Regenerate.
- **Sales follow-up alerts** are report-only, owned by the HubSpot company owner. Thresholds are in `src/config/sales-follow-up.ts`. Four lists: key accounts with no contact for 30+ days, at-risk accounts with no outreach for 14+ days, new accounts with no contact since their first order, and overdue open tasks. They appear on the Needs attention page, the Data issues page, and `/api/data-issues`.

### Write buttons (built, feature flag OFF)
- Add note, Log a call, Create follow-up task. They need a Google sign-in whose email matches a HubSpot owner.
- They use a separate token in `HUBSPOT_ACTIVITY_WRITE_TOKEN`. The buttons stay off until it exists. Scopes it needs: `crm.objects.notes.write`, `crm.objects.calls.write`, `crm.objects.tasks.write`, `crm.objects.companies.write` and `crm.objects.contacts.write`. The last two only associate the new item.
- Created items carry a "[Logged from ARK]" marker.
- A test (`src/lib/activity/write.test.ts`, run by `prebuild`) fails the build if anything other than the three create calls is used with the write token, or if the read token is used for a write.
- **Never tested live.** There is no write token yet. When Weston adds it, test the three forms together with him.

### Admin pages
- **Needs attention** (`/admin/needs-attention`): the checks that used to be a card on Sales Overview. That card was removed from Sales Overview on Weston's request.
- **Data issues** (`/admin/data-issues`).

## Open items and notes
- 1 of 397 unit tests failed in the last full run (Dec 20, 2026, Phase 7): "writes header dates as month/day/year". It failed before Phase 7.
- `eslint` on the Phase 7 files reports older errors only: setState in an effect in `dashboard-shell.tsx` (around lines 393 and 399) and `sales-tier-bands.tsx` (line 37).
- `eslint` reports two `prefer-const` errors in `src/lib/sources/connectors/hubspot.ts` (lines around 555 and 904). They are older than this work.
- `docs/dsd-partner-name-variants.csv` is obsolete since matching moved to the config table.
- Untracked and deliberately not pushed: `.neon`, `.next-start.log`, `.next-start.err.log`, `tmp-mtd-live.mjs`.
