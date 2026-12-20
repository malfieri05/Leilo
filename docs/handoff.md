# Handoff

Last updated Dec 20, 2026. Read `CLAUDE.md` first: it holds the standing rules. This file holds the status and the report from the work so far.

## Phase status

The work is split into 7 phases. The owner (Weston) approves each one. **Phases 3 and 4 are built and waiting for browser review. Do not start Phase 5 until Weston says "continue to phase 5".** After each phase, list the files changed, data that is missing, and anywhere the account/location definition was unclear.

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Audit, shared data layer, routes (`/accounts`, `/accounts/[id]`, `/locations/[id]`, `/distributors`, `/distributors/[id]`) | Done. Pages exist in a basic Phase 1 form. |
| 2 | `/accounts` directory: Accounts/Locations toggle, status tiles, filters, sortable and paginated tables, Columns menu, Export, dashboard tile relabeling, sidebar entries | Done. Approved by Weston on Dec 20, 2026. Committed (`feae893`) and pushed to both repos. |
| 3 | `/distributors` directory: type tiles, filters, full table | **Built and committed locally. Not checked in the browser, not pushed.** See "Phase 3" below. |
| 4 | Account detail page (full spec: KPI tiles, revenue chart, "How they buy", chain information, order history, SKUs) | **Built and committed locally, awaiting browser review. Not pushed.** See "Phase 4" below. |
| 5 | Location detail page (full spec) | **Not started** (basic page exists) |
| 6 | Distributor detail page (full spec: sales-to vs sales-through chart, territory map, retailers served) | **Not started** (basic page exists) |
| 7 | Connect everything: map popup links, name links everywhere, global search (Ctrl+K), back-button state | **Not started** |

The full, word-for-word Phase 2 to 7 specs are in [`docs/phase-specs.md`](phase-specs.md).

Work done outside the phases, at Weston's request, is listed under "Done so far" below.

## Fixed: type error in `sales-overview.ts`

Fixed on Dec 20, 2026 with Weston's OK (commit `9d362a3`). `npx tsc --noEmit -p .` now reports no errors.

- **Cause:** TypeScript limited the `industries` list to the four names in `ACTIVE_DISTRIBUTOR_INDUSTRIES`, but the code also adds other HubSpot industry values to it. The error failed the Vercel build.
- **Fix:** `industries` is declared as `{ industry: string; count: number }[]`. Runtime behavior is unchanged.

## Done so far

### Phase 4: account detail page `/accounts/[id]` (built, awaiting browser review)
- Header with tags, owner and first order date, the Region / Period bar, KPI tiles, monthly revenue chart, "How they buy", Locations with Chain information (multi-location accounts only), order history, SKUs, contacts and activity. A single store shows its address in the header and has no Locations section.
- **Every number tile opens the record drawer.** Revenue and order tiles load orders. The SKU and location tiles use rows already on the page, so they run no extra query. The drawer gained location and SKU lists; the dashboard lists are unchanged.
- **Tile labels follow the chosen period** ("YTD revenue" becomes "MTD revenue"). Region and period apply to the whole page, except that lifetime revenue and order history ignore the period and the chart always shows the calendar year.
- **Chart:** January to the current month. The last month stops on the same day in both years, so the year adds up to the YTD tile and its prior-year figure.
- **SKUs carried** uses the same 90-day rule as the tile. "Not carried" marks SKUs the account stopped ordering, and SKUs it never bought that other retailers bought in the last 12 months.
- **"How they buy" links:** DSD partners match by company ID through `src/config/dsd-partners.ts`. KEHE and UNFI link to their company when there is exactly one active record, otherwise to the filtered distributor list. Distributor links now also work for the second record of a same-name pair.
- **Add note** appears in the header only when the write token exists. It is hidden today.
- **Not built, because the data is not in the app:**
  - Decision level: HubSpot has `chain_decision_level`, but the sync does not read it. Chains show a line that says so.
  - Chain status: HubSpot has `chain_status` (share of stores that ordered in the last 120 days), also not synced. Chain information shows our account status and the count of locations by status instead.
  - SKUs carried vs authorized: the only authorized list found in HubSpot is `sprouts_authorized_skus` (Sprouts stores only), not synced. The page shows carried only.
- **Unclear or inconsistent:**
  - Total locations can be higher than the rows listed when a region is chosen, because one uses the company's state and the other can also use the order's ship-to state. Penetration is capped at 100% for the same reason.
  - The SKU card on `/locations/[id]` and `/distributors/[id]` counts every SKU ever bought, while its tip says 90 days. Left for Phases 5 and 6.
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

### Phase 3: `/distributors` directory (built, awaiting browser checks and review)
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
- Sidebar has Accounts and Distributors (including the collapsed rail). `/locations/*` keeps Accounts lit.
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
- **Activity sync** is read-only: the last 12 months of notes, calls, meetings and tasks, newest first, with HubSpot links. It runs from the cron route `/api/cron/hubspot-activity` (4 times a day in `vercel.json`). Chain accounts include parent and location activity, labeled by location.
- **Emails are not syncing yet.** The read token gets a 403. It needs the scope `sales-email-read` (or `crm.objects.emails.read`).
- **Contacts:** up to 3 per company, with title, email and phone.
- **AI summary:** Google Gemini `gemini-3.5-flash-lite` through `@ai-sdk/google`, key `GOOGLE_GENERATIVE_AI_API_KEY`, server-side only. It is cached in our database and never written to HubSpot. About $0.0003 per summary, roughly $1.80 for a full backfill and $1 to $3 a month steady. Auto-generation is off (`AI_SUMMARIES_AUTO` unset). Summaries are generated when a user clicks Generate or Regenerate.
- **Sales follow-up alerts** are report-only, owned by the HubSpot company owner. Thresholds are in `src/config/sales-follow-up.ts`. Four lists: key accounts with no contact for 30+ days, at-risk accounts with no outreach for 14+ days, new accounts with no contact since their first order, and overdue open tasks. They appear on the Needs attention page, the Data issues page, and `/api/data-issues`.

### Write buttons (built, feature flag OFF)
- Add note, Log a call, Create follow-up task. They need a Google sign-in whose email matches a HubSpot owner, so guests are read-only.
- They use a separate token in `HUBSPOT_ACTIVITY_WRITE_TOKEN`. The buttons stay off until it exists. Scopes it needs: `crm.objects.notes.write`, `crm.objects.calls.write`, `crm.objects.tasks.write`, `crm.objects.companies.write` and `crm.objects.contacts.write`. The last two only associate the new item.
- Created items carry a "[Logged from ARK]" marker.
- A test (`src/lib/activity/write.test.ts`, run by `prebuild`) fails the build if anything other than the three create calls is used with the write token, or if the read token is used for a write.
- **Never tested live.** There is no write token yet. When Weston adds it, test the three forms together with him.

### Admin pages
- **Needs attention** (`/admin/needs-attention`): the checks that used to be a card on Sales Overview. That card was removed from Sales Overview on Weston's request.
- **Data issues** (`/admin/data-issues`).

## Open items and notes
- 1 of 344 unit tests failed in the last full run (Dec 20, 2026): the "YTD" vs "Year to date" label in `sales-overview-model.test.ts`. It is older than Phase 2.
- `eslint` reports two `prefer-const` errors in `src/lib/sources/connectors/hubspot.ts` (lines around 555 and 904). They are older than this work.
- `docs/dsd-partner-name-variants.csv` is obsolete since matching moved to the config table.
- `DATA_ISSUES_API_TOKEN` is in `.env.local`. The same value must be added on Vercel.
- Untracked and deliberately not pushed: `.neon`, `.next-start.log`, `.next-start.err.log`, `tmp-mtd-live.mjs`.
