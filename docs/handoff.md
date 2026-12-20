# Handoff

Last updated Dec 20, 2026. Read `CLAUDE.md` first: it holds the standing rules. This file holds the status and the report from the work so far.

## Phase status

The work is split into 7 phases. The owner (Weston) approves each one. **Phase 2 is built and waiting for Weston's review. Do not start Phase 3 until Weston says "continue to phase 3".** After each phase, list the files changed, data that is missing, and anywhere the account/location definition was unclear.

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Audit, shared data layer, routes (`/accounts`, `/accounts/[id]`, `/locations/[id]`, `/distributors`, `/distributors/[id]`) | Done. Pages exist in a basic Phase 1 form. |
| 2 | `/accounts` directory: Accounts/Locations toggle, status tiles, filters, sortable and paginated tables, Columns menu, Export, dashboard tile relabeling, sidebar entries | **Built, awaiting review.** Not committed or pushed. |
| 3 | `/distributors` directory: type tiles, filters, full table | **Not started** |
| 4 | Account detail page (full spec: KPI tiles, revenue chart, "How they buy", chain information, order history, SKUs) | **Not started** (basic page exists) |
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

### Phase 2: `/accounts` directory and dashboard labels (built, not committed)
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
- 5 of 316 unit tests failed in the last full run (`hero-axis`, `revenue-trend-chart`, `prompt`, `theme`, and the "YTD" label in `sales-overview-model`). Only `sales-overview-model` was checked as untouched by this work. The rest may be a test-runner problem, not code. Confirm before relying on them.
- `eslint` reports two `prefer-const` errors in `src/lib/sources/connectors/hubspot.ts` (lines around 555 and 904). They are older than this work.
- `docs/dsd-partner-name-variants.csv` is obsolete since matching moved to the config table.
- `DATA_ISSUES_API_TOKEN` is in `.env.local`. The same value must be added on Vercel.
- Untracked and deliberately not pushed: `.neon`, `.next-start.log`, `.next-start.err.log`, `tmp-mtd-live.mjs`.
