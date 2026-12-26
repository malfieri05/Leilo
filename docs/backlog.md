# ARK backlog

Weston's prioritized list. Update the status here when an item's commit lands. History and details are in [`handoff.md`](handoff.md).

| # | Item | Status |
|---|---|---|
| 1 | Reorder Radar: locations that are late for their usual reorder | Done |
| 2 | Cut the dead space at the top of tabs | Done |
| 3 | POD gaps / white space (`/pod-gaps`, under Accounts; Gaps panels on account and location pages; My Accounts tile) | Done |
| 4 | Velocity: dollars and units per POD per week | Done |
| 5 | Rep scorecard / My Accounts | Done |
| 6 | Distributor weeks of supply (on Stock Status / Fill Rates, `/stock-status`, and the KEHE distributor page). KEHE only: no other distributor sends stock data, and KEHE orders don't say which warehouse shipped, so it is per SKU across all KEHE warehouses | Done |
| 7 | Promo tracker: on Promo Calendar (`/promo-calendar`), plus a promo summary on each account with a promo | Later (see below) |
| 8 | Charts: new vs lost locations waterfall, POD growth over time, state heat map, cohort chart | Done |
| 9 | Last-synced badge | Done |
| 10 | Monday email digest | Later (see below) |
| 11 | CSV export on every table | Done |
| 12 | Goals tab in the sidebar: `/goals`, under Finance ▾, with the 2027 goals (item 25) | Done, merged and pushed |
| 13 | Bookmarks: save a view (page, filters, period) from the header; personal and team bookmarks in the sidebar | Done |
| 14 | Quarterly views: QTD and Q1 to Q4 (with a year) in every Period filter | Done |
| 15 | Users page (`/admin/users`, admins only): invite, remove, admin switch, HubSpot owner, change log. Emailing invites needs Resend (`RESEND_API_KEY`, `EMAIL_FROM`), the same service as item 10 | Done |
| 16 | New Customers page (`/new-customers`): new customers and new-to-a-channel locations, with My Accounts tiles and account/location badges | Done |
| 17 | Split Map into Retailer Map (`/retailer-map`, under Accounts) and DSD Map (`/dsd-map`, under Distribution) | Done |
| 18 | Product Fit: POD Gaps flags a never-ordered product type only where it fits the Industry Type; admins set the rules on `/admin/product-fit` | Done |
| 19 | Greenspoon page (`/greenspoon`, first under Resources ▾): three links (Power BI, OneDrive, Google Drive) | Done Dec 24, 2026 |
| 20 | Supplement facts for SKU Info: a panel or file per SKU | Open |
| 21 | Round 2 app-wide polish: table names right-aligned with all other columns and headers centered, everywhere; explanation text on cards moved into info tips, everywhere | Open |
| 22 | Rebuild SPINS completely | Open |
| 23 | Reformat Promo Calendar completely | Open |
| 24 | Rethink the formatting of Finance grocery ROI | Open |
| 25 | Goals content (the content for item 12): four views, pace, retention, edit mode | Done, merged and pushed |
| 26 | Per-user permissions: control what each user can see, e.g. not other reps' accounts | Open |
| 27 | Remove data ARK no longer pulls (possibly Shopify) | Open |
| 28 | KEHE DC stock status reporting gap: now "No movement" with streaks and KEHE data error labels, plus ARK weeks of supply by DC from the stock report history | Done (5426ad3, bfc2b1d) |
| 29 | Clean up the velocity sections | Open |

## Extra rounds

| Item | Status |
|---|---|
| Find New Leads on Lead Gen (`docs/lead-finder.md`) | Merged Dec 26 (`e7776b6`, fixes `01694a9`, `74fd6df`); production needs one store data load |
| Goals: Revenue per customer (plan metric) and Avg store run rate (store health) | Done Dec 26 (`cec6a2e`, `01d0108`); production needs the one-time Goals script after the deploy |
| Speed round 2: audit fixes, refresh order, Lead Gen cache, smaller browser bundles (`docs/perf/after.md`) | Done Dec 26 (`4a068e5..`), not pushed yet |
| Saved per-line facts for new custom ranges (`docs/perf/daily-totals-proposal.md`) | Proposal, waiting for Weston |
| Cleanup round: old tables, Shopify copies, dead files and env vars (`docs/perf/speed-audit.md`, "Old code") | Open |

## Later

| | Item | Needs |
|---|---|---|
| a | Direct non-extract: Direct revenue with and without Kava extract, on the Direct page and Sales overview | |
| b | Regions in the SPINS data report | |
| c | Promo Calendar / promo tracker (item 7) | A promo data source |
| d | Monday email digest (item 10) | Resend (`RESEND_API_KEY`, `EMAIL_FROM`) |
