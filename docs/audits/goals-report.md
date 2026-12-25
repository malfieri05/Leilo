# 2027 Goals page: final report

Written Dec 25, 2026. Everything is on `agent2/work`; nothing was pushed. **Last Goals code commit: `ccd28f3`.** Merge up to this report's commit to get Goals without the lead test.

## Results

| Check | Result |
| --- | --- |
| Number snapshot, before (`73b210f`) against after | **4,996,110 values, 0 different**, all 11 groups |
| Tests | 839 of 839 pass |
| Typecheck, lint (changed files), build | Clean |
| Browser | All four views and edit mode, light and dark, 2560x1440, 1440x900 and phone; no sideways scrolling |
| Non-admin | Sees no edit controls, and the server refuses direct edit calls |
| Simultaneous edits, undo | Checked with real edits on the Neon branch; every goal was as before afterward |
| Speed | ARK's numbers take about 11 seconds to work out after a sync; a cached page answered in 47 ms on the dev server |

The snapshot ran just before the review fixes below. Those fixes touch only Goals files, which no other page uses.

**Review.** Two senior-reviewer passes found no blockers. All High findings were fixed, each round in its own commits (`5f11adb`, `ea4a0fc`, `9e39a9a`, `ccd28f3`). The second round's fixes were tested but not reviewed a third time.

**Screens.** Each view opens with a row of tiles (revenue, customers, PODs and, on Overall, EBITDA and retention). Below are cards with 2026, the 2027 goal, 2027 now, % of goal and pace. Sum checks sit under each table. Edit mode turns the same cards into fields with drag handles, Undo and a change log.

## For agent 1: merging

### Adapter swap

Replace only the function bodies. Keep the names, inputs and outputs.

| File in `src/lib/goals/adapters/` | Function | Returns | Point it at |
| --- | --- | --- | --- |
| `avg-revenue-per-location.ts` | `goalAvgRevenuePerLocation({ sql, organizationId, asOf })` | `{ all, established, locations, establishedLocations }` | `avgRevenuePerLocation()` |
| `active-customer-count.ts` | `goalActiveCustomerCount({ sql, organizationId, asOf, today })` | `{ counts: { all, nationwide, southeast, california }, source, savedOn? }`; `source` is `"hubspot"`, `"saved"` or `"orders"` | `activeCustomerCount()` |

Keep `saveCustomerSnapshot`: it stores the Dec 31 customer count that 2027 is measured from. After the swap, compare with today's values: average $1,055, established stores $1,785, customers 2,598 (1,296 / 549 / 753).

### Shared files

- **`src/lib/db.ts`:** if you also changed `SCHEMA_STAMP`, use a new value, or the Goals tables will not be created.
- **`src/lib/sales-warm.ts`:** add `loadGoalFacts(GOAL_YEAR, today)` to `laterViews`. Without it the first visitor after a sync waits about 11 seconds.
- **Customer count:** have the sync job call `saveCustomerSnapshot` daily. Today it is saved only when someone opens Goals.
- Also changed: `package.json`, `globals.css` (`.goal-table`), `db/schema.ts`, `page-meta.ts` and three docs.

## Where the goals doc and ARK disagree

2026 through Dec 24. ARK's number is what the page shows. Customers are locations.

| Item | Doc | ARK |
| --- | ---: | ---: |
| Total 2026 revenue | $3.88M | $3.90M |
| California DSD | $370K | $399,073 |
| Southeast DSD | $238K | $225,939 |
| LAD | $324K | $338,881 |
| John Lenore | $41K | $60,192 |
| EastSide | $27K | $14,569 |
| Cali Sober | $29K | $33,698 |
| Gusto / IAK | $0 / $0 | $5,069 / $1,762 |
| INFD | removed | $51,038 |
| BPS, My Beverage, other | $18K | about $19.3K |
| Wholesale and other Direct | $1,315K | $1,241K |
| RepRally | $75K | $70.7K |
| Extract and flakes | $465K | about $505K |
| Powders | $80K | about $109K |
| PODs: total / Southeast / California / Nationwide | 6,475 / 1,299 / 1,826 / 3,350 | 6,345 / 1,332 / 1,684 / 3,329 |
| Customers, California | 751 | 753 |
| Direct customers: Nationwide / Southeast / California | 977 / 420 / 150 | 979 / 424 / 148 |
| KEHE customers: Nationwide / Southeast / California | 476 / 255 / 441 | 471 / 262 / 436 |

Inside the doc itself: Direct sources add up to $36K more than the $1.95M Direct goal, Southeast distributors add up to $533.5K against $533K, and the channel goals add up to $5.999M.

Retention is also a little higher than in the baseline audit (74.3% instead of 74.2%) because 11 Island Vibes stores were marked self-distribution since.

## Decisions for Weston

1. **Dec 31 customer count (time-sensitive).** 2027 growth is measured from it, and production saves nothing until Goals is live. Either deploy before Dec 31 and have someone open the page that day, or accept a count worked out from orders.
2. **Direct sources are $36K over the $1.95M goal.** Lower a source or raise the goal. The page shows the mismatch.
3. **Day-180 reorder goal.** The doc's 52% is Southeast's figure; the national one is 50.0% (169 of 338 locations). Which should be the baseline?
4. **INFD.** The doc removed it, but it bought $51,038 in 2026. It now sits in "Other and new partners", whose 2026 is $138K against a $35K goal.
5. **Blank goals.** Product types and the items marked TBD in the doc have no goal yet. Type them in with Edit.
6. **New partners** show Behind before their launch month. Leave it, or give them quarterly targets?
7. **AM Spirits** is not in HubSpot, so its progress cannot be tracked until it is added.
8. **Editing** is limited to admins. Tell us if anyone else needs it.
