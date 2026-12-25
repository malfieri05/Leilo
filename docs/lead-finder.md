# Find New Leads

The panel at the top of Lead Gen (`/lead-gen`). It lists open stores that are not in HubSpot, by Industry Type and state. It runs only when someone clicks **Run report**, and any signed-in person can run it. All counts are **locations**.

There is no score. Three tests failed to predict good stores well enough, the last on California C-stores (`docs/audits/lead-model-test-cstores.md`). Hand-check results: `docs/audits/lead-finder-hand-check.md`. Area numbers are shown as facts.

## Where things are

| Part | File |
| --- | --- |
| Industry Types, notes, thresholds, limits | `src/config/lead-finder.ts` |
| What a listing is, and what is never a lead | `src/lib/lead-finder/classify.ts` |
| Matching listings to HubSpot companies and licenses | `src/lib/lead-finder/match.ts` |
| Building a report | `src/lib/lead-finder/report.ts` (rules), `run.ts` (database) |
| State license files | `src/lib/lead-finder/licenses.ts` |
| Tables | `src/lib/lead-finder/schema.ts` |
| Server actions | `src/app/(dashboard)/lead-gen/find-leads-actions.ts` |
| Screen | `src/components/lead-finder/` |
| Store data load | `scripts/leads/refresh.mts` |

## Rules

- **Open:** the source says open and is at least 90% sure, or a state license proves it.
- **Existing companies:** a listing matched to a HubSpot company by address, phone, or name nearby is left out. A match to a Past Customer goes to Win back. A match that is not certain goes to Possible existing account.
- **Liquor licenses:** checked for liquor stores in Florida, California, Texas, New York and Colorado. A liquor store there needs an active license at its address. Everything else says "License not checked".
- **DSD partner coverage** uses the partner territories already in the app, by company ID. No partner is matched by name.
- **Coverage:** the share of our current customers of that type the store data contains, nationwide and in the state. Under 70% shows a warning.
- **Limit:** a report shows the 5,000 leads nearest to a customer and says when there were more.
- **Saved reports:** every run is saved for everyone, up to 100. The oldest is removed first. Opening one shows it as it was. The person who ran it or an admin can delete it.
- **Religion** is by county, for context. It is not a filter. Race and ethnicity are not loaded.

## Sources

All are free and need no account or key.

| Source | Used for | Terms |
| --- | --- | --- |
| Overture Maps places | Stores, and distance to gyms, grocery stores, yoga studios, kava bars, smoke shops | Credit Overture Maps Foundation (shown on the page) |
| Census ACS 2020 to 2024 | Income, age, married and single, population density | Public |
| Census LEHD jobs (LODES8) | Jobs within a mile | Public |
| 2020 U.S. Religion Census | County religion | Credit shown on the page |
| Florida DBPR, California ABC, Texas TABC, New York SLA, Colorado LED | Active liquor licenses | Public records |

The page shows the date of each.

## Refreshing

Nothing is on a schedule.

- **License files:** an admin clicks **Refresh license files** on the panel.
- **Store data:** run by hand, because the download is too large for the website. It writes only the `lead_*` tables of the database in `.env.local`.

```
npm install --prefix scripts/leads
npm run leads:refresh -- --release 2026-12-16.0
npm run leads:refresh -- --release 2026-12-16.0 --yes
```

The first run builds the data and prints the database it would write to. `--yes` writes it. Current release names are at https://docs.overturemaps.org/release/latest/. `--work <folder>` keeps the downloads for next time (about 750 MB; default `tmp-leads`, not committed). Changing `classify.ts` or `LEAD_TYPES` needs a new load. Saved reports are not touched.

## Going live

1. Merge and deploy. The tables are created on the first request. Until step 2, Run report says the store data has not been loaded yet.
2. Whoever holds the production database address runs the load above against it, once. It adds about 175 MB.
3. Run one report and check the source dates.
