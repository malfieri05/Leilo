# Phase 2 to 7 specs

Word-for-word copy of Phases 2 to 7 from Weston's original request (Dec 19, 2026). Not summarized or edited. Phase 1 is done. See docs/handoff.md for status. Phase 2 is done. Phases 3, 4 and 5 are built and waiting for browser review. Phase 6 starts only when Weston says "continue to phase 6".

--- PHASE 2: ACCOUNTS / LOCATIONS DIRECTORY (/accounts) ---
- Add "Accounts" to the left sidebar directly under the Sales Overview dropdown.
- A clear segmented toggle at the top: [ Accounts | Locations ]. The toggle changes the table, the status tile counts, and the subtitle. Store the choice in the URL.
- Subtitle states both totals, e.g. "X accounts · Y locations".
- Clickable status tiles (All, Key, Mature, New, At risk, Past customer) showing counts for whichever level is selected, labeled with that level.
- Search plus filters: Industry Type, Buys through, State, Owner, Last order, and (Accounts view only) Single store vs Multi-location.
- Accounts table columns: Account (link), Industry type, Status, Buys through, Locations (ordering / total), Penetration %, Last order, YTD revenue, vs last year, SKUs carried, Open in HubSpot.
- Locations table columns: Location (link), Parent account (link), Industry type, Status, Buys through, State, Last order, YTD revenue, vs last year, SKUs carried, Open in HubSpot.
- Sortable, paginated ("Showing X–Y of Z"), a Columns menu to show/hide columns, and remembered sort/column choices. Export exports exactly the filtered table at the selected level.
- Update the existing Location Snapshot / status tiles on the dashboard to use the same labels and the same toggle (or show accounts and locations side by side), so a number like "432 At risk" always says which level it is.

--- PHASE 3: DISTRIBUTORS DIRECTORY (/distributors) ---
- Add "Distributors" to the sidebar directly under Accounts.
- Type tiles (All, DSD partners, KEHE, UNFI, Brokers, Past distributors) with counts; search and filters (Type, State/territory, Status, Owner).
- Table: Distributor (link), Type, Territory, Status, Accounts served, Locations served, Sales to, Sales through, SKUs carried, Last order, Open in HubSpot.

--- PHASE 4: ACCOUNT DETAIL PAGE (/accounts/[id]) ---
1. Breadcrumb (Accounts / Account name), large title, tags (Industry Type, Status, Buys through, "Single store" or "X locations"), meta line (owner, first order date). Buttons: Add note, Open in HubSpot.
2. KPI tiles: Lifetime revenue, YTD revenue vs last year, Orders YTD, Last order (with "X days ago"), SKUs carried, and for multi-location accounts: Ordering locations / Total locations and Penetration %.
3. Row: monthly revenue chart (this period solid line, prior year dotted line) | "How they buy" card (channel, distributor link, decision level if available).
4. Locations section (multi-location accounts only): a "Chain information" summary (total locations, ordering locations, penetration %, chain status, SKUs carried vs authorized if available) and a table of every location with status, last order, YTD revenue, SKUs carried, each linking to /locations/[id]. For a single-store account, hide this section and show that store's address in the header instead.
5. Row: Order history | SKUs carried (flavor color dot, last ordered date, "Not carried" tag for gaps) | Contacts and notes (Add note writes to HubSpot if supported; otherwise hide the input and tell me).
6. Every number tile opens the existing drill-down drawer with the records behind it, at the correct level.

--- PHASE 5: LOCATION DETAIL PAGE (/locations/[id]) ---
- Breadcrumb: Accounts / Parent account / Location name. Tags: Status, Buys through, DSD partner if any. Address and store number in the header.
- KPI tiles: YTD revenue vs last year, Orders YTD, Last order, SKUs carried, fill rate if available at store level.
- Monthly revenue chart (solid vs dotted prior year), order history, SKUs carried vs authorized, contacts, notes.
- A small "Part of [Parent account]" card linking up, showing the parent's location count and penetration.

--- PHASE 6: DISTRIBUTOR DETAIL PAGE (/distributors/[id]) ---
1. Breadcrumb, title, tags (type, status), onboarding date and owner, Add note, Open in HubSpot.
2. KPI tiles: Sales to, Sales through, Accounts served, Locations served, SKUs carried (e.g. "5 of 6"), Last order, Fill rate (hide if no data).
3. Row: "Sales to vs sales through" grouped monthly bar chart | Territory map card in the same style as the DSD territory coverage map, zoomed to this distributor's territory, with served locations as pins and a "View on full map" link.
4. Row: Retailers served table with an [ Accounts | Locations ] toggle (name link, Industry Type, Status, Last order, YTD sales through, "See all" link to /accounts filtered to this distributor) | SKUs carried (with "Not carried" upsell tags) | Contacts and notes.

--- PHASE 7: CONNECT EVERYTHING ---
- DSD territory map popup: add a "View distributor" link.
- Drill-down drawer rows, data-gap "Fix these" lists, chain accounts lists, and fill rate tables: names link to the correct account, location, or distributor page.
- Global search at the top of every page (also Ctrl+K / Cmd+K) across accounts, locations, distributors, and SKUs, with results grouped by type, the level labeled, and keyboard navigation.
- Browser back returns to the exact previous view with filters intact.

After each phase, list the files changed, anything you could not build because data is missing, and any place where the existing account/location definition was unclear or inconsistent.
