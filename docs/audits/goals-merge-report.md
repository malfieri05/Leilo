# 2027 Goals: merge, adapter swap and launch prep

Written Dec 25, 2026 (agent 1). Agent 2's Goals work is merged into `Weston-Branch` up to `4a9cec8`. Nothing is pushed.
All testing ran against the Neon test branch `agent1-goals`; no goals data has reached production.

## Results

| Check | Result |
| --- | --- |
| Number snapshot, before (`dbb6f58`) against after (`70bc74d`), on the test branch | **5,574,888 values, 0 different**, all 11 groups |
| Tests | 862 of 862 pass |
| Typecheck, lint (changed files), build | Clean |
| Browser | All four views, light and dark, desktop (1440x900) and phone (375): no errors, no sideways scrolling |
| Edit mode | Changed a goal, added a goal, checked Publix in Southeast and saw it checked in Overall, then undid all three |
| Senior review | No blockers. 1 High, 3 Medium, 7 Low; fixes below |

## Merge

`git merge 4a9cec8` (commit `8385eb7`). Two files had conflicts, both resolved by keeping both sides:

- `package.json`: the test list. Both sides' tests are listed; every listed file exists.
- `docs/handoff.md`: both entries kept.

## Adapter swap (`d8fb7dc`)

- `avg-revenue-per-location.ts` calls `avgRevenuePerLocation()`, for the headline and the established-store figure.
- `active-customer-count.ts` calls `activeCustomerCount()` (now `activeCustomerCounts()`, one map read for all three
  territories). Goals "Nationwide" is every state outside the Southeast and California, so it is the country minus those two.
- The temporary logic is gone. The saved-count and orders fallbacks for past days stay.

On the page, as of Dec 25 (they match the helpers exactly):

| | Before (agent 2's temporary logic) | After |
| --- | --- | --- |
| Customer locations, all | 2,598 | 2,557 |
| Nationwide / Southeast / California | 1,296 / 549 / 753 | 1,270 / 540 / 747 |
| Average revenue per location (a year) | $1,055 | $1,278 |
| Established stores (12+ months) | $1,785 | $1,827 |

## Your decisions, applied

- **Dec 31 customer count:** the warm-up after each sync saves it on Dec 31, Chicago time. See "Dec 31 count" below
  for one change from "once".
- **Direct revenue:** the $1.95M goal stays. The sources are not changed yet; the proposed split is below.
- **Day-180 reorders:** the 2026 baseline is the national 50.0% (169 of 338 locations); the goal stays 65% (`5d41464`).
- **INFD:** its $51,038 stays in 2026 under "Other and new partners", with no 2027 goal of its own; the note says so.

## Production data

- The tables are created on the first request after deploy, the usual way (`SCHEMA_STAMP` "2026-12-26-goals-2027").
- The seed only inserts (`ON CONFLICT DO NOTHING` on fixed IDs). A test (`06272c7`) fails if it ever updates or deletes.
- Checked on the test branch: I edited one seeded goal and deleted another, then ran the seed twice more. It still had
  138 goals, 62 sections, 247 placements and 69 parents, and the edit and the deletion were kept.
- Production has no goals tables yet (read-only check), so the first deploy inserts the current seed, with your
  decisions above.
- Changing `seed.ts` after that first deploy does nothing to production. Later changes are made on the page.
  `docs/database.md` now says so.

## Load times

| | Before | After |
| --- | --- | --- |
| Local production build, cold, no warm-up | 11.0 s | 8.3 s |
| Local production build, first visit after the warm-up | 11.0 s (nothing warmed Goals) | 0.25 s |
| Local production build, cached | 0.13 to 0.16 s | 0.13 to 0.20 s |
| ARK's numbers worked out with no cache (script), today Dec 25 | 16.3 s | 3.1 s |
| Same, today Feb 15, 2027 | 9.3 s | 6.9 s |

What changed:

- **Warm-up:** Goals is the first of the later warm views (`ce09e05`), so it is built after each sync, deploy and new day,
  before anyone opens it.
- **Reorder Radar:** today's overdue count reuses the Reorder Radar's shared result. Other days skip the run rates they
  never used (`bc207a7`).
- **Customer count:** read from the map once for all three territories, not three times.

Two limits on the 2 s target:

- **Cold page:** a page with nothing cached still takes about 8 s, so the target holds because of the warm-up. Goals is
  in the later views (CLAUDE.md puts slow extras there), so for the few seconds between a sync's numbers going live and
  the Goals warm-up finishing, a visitor could still wait.
- **2026 baselines:** they are worked out again once per sync inside the warm-up, never while a visitor waits. Freezing
  them for good would need a cache that ignores the data version, which the cache rules and their test forbid, and it
  would stop late HubSpot order fixes from reaching the baseline. The one baseline that cannot be worked out again, the
  Dec 31 customer count, is saved and stays fixed.

**Edits show at once.** The goals themselves are read live on every request and only ARK's numbers are cached, so an
edit changes nothing in the cache. Checked in the browser: the new goal and the sum checks updated on the next view.

Live times come after the deploy.

## Year rollover

ARK's numbers with the clock at each day, America/Chicago, against the test branch:

| Day | Result |
| --- | --- |
| Dec 30, 2026 | 69 baselines marked "not final"; every 2027 goal shows "Starts Jan 1"; no errors |
| Dec 31, 2026 | Same. The warm-up saves 747 / 1,270 / 540 under Dec 31 |
| Jan 1, 2027 | "Not final" labels gone (0). Revenue "now" is $0 and pace expects $12,098 for the day. The customer baseline is read from the saved Dec 31 row. No NaN, Infinity or divide-by-zero anywhere in the results or retention |
| Feb 15, 2027 | Pace grows with the ramp (total revenue expected $534K by then); Southeast Q1 compared; day-180 baseline 50.0% |
| Jul 1, 2027 | Q1 and Q2 compared in full. Q3 reads Behind on its first day, since the test data has no 2027 sales. Nothing breaks |

- **EBITDA:** no entries yet, so it shows a dash and no pace, as designed.
- **Dec 31 count:** saved, and later saves the same day can only replace it during Dec 31. A warm-up on Jan 1 left it
  alone.

### Dec 31 count: one change from "once"

You asked for it to be saved once. The review showed that the first save on Dec 31 comes from the warm-up at Pacific
midnight, using the Dec 30 evening sync. With first save wins, every sync on Dec 31 would have been locked out, and a
partial sync's count would have stuck for good. Now each save on Dec 31 replaces it, so it ends with the day's last
count. Nothing saves under Dec 31 after the day ends, so from Jan 1 it stays fixed (`5880832`).

## Senior review (agent 2's last two fixes `9e39a9a` and `ccd28f3`, the merge, the swap and items 2, 3 and 5)

No blockers. The cache rules hold, the data version passes correctly into the shared Reorder Radar and map results,
the territory subtraction counts nothing twice, and there is no divide-by-zero on Jan 1.

| Finding | Done |
| --- | --- |
| High: seed edits do nothing where the goals already exist | Production has none yet (checked), so the first deploy gets the current seed. Documented |
| Medium: first save wins on Dec 31 locks in the Dec 30 evening count | Fixed, `5880832` |
| Medium: customer growth compared today's HubSpot count with a year-ago count from orders (other rules); the "2% below" note was unchecked | Growth is hidden when the year-ago count comes from orders; note reworded, `d389fd1` |
| Medium: Goals numbers are not in the number snapshot | Not done: a follow-up (the snapshot proves other pages did not move) |
| Low: warm test listed twice; saved counts read rows of any metric | Fixed, `06199d3` |
| Low: `GOAL_YEAR` must move before Dec 31, 2027, or the 2028 baseline is not saved | Noted in `config/goals.ts` |
| Low: `docs/database.md` out of date | Fixed, `70bc74d` |
| Low: three test files never in the test list; a test that undo never hard-deletes; January average revenue tooltip; undo message names one skipped change | Left for later |

Because of the customer growth fix, "vs last year" for customer counts stays blank through 2027: daily counts are only
saved from now on. Pace against the goal is not affected.

## Direct split (approved by Weston, Dec 25, 2026)

The workbook's sources add to $1,986K against the $1.95M goal. 2026: Airgoods $239K, RepRally $75K, Wholesale and other $1,315K.

| Source | Workbook | Proposed | Growth on 2026 |
| --- | --- | --- | --- |
| Airgoods | $311K | $305K | +28% |
| RepRally | $97K | $95K | +27% |
| Wholesale site and other Direct | $1,578K | $1,550K | +18% |
| Total | $1,986K | $1,950K | +20% |

Weston approved this split. It cuts each source by the same 1.8% and keeps the workbook's mix: $305K + $95K +
$1,550K = $1,950K exactly. The seed and its test now use it (the test checks the sources add up to $1,950,000).

## The four smaller decisions (Weston's answers, Dec 25, 2026)

5. **Blank goals.** Product types and the items marked TBD have no number. The page shows them with no goal and no pace.
   Decided: launch as is; the numbers get typed in on the page later.
6. **New partners show Behind before launch.** Tennessee, North Carolina and the other new partners have a yearly goal
   but no sales until their launch month, so they read Behind from Jan 1. Recommendation: give each one quarterly
   targets with $0 before its launch quarter (Edit, goal settings), so pace starts at launch. None of them had any
   2026 sales in the synced orders. Suggested launch quarters, waiting for Weston's approval:

   | Partner | 2027 goal | Suggested launch quarter | Why |
   | --- | --- | --- | --- |
   | Tennessee (Empire TN or new partner) | $50K | Q1 | Plan: launch in February |
   | North Carolina partner | $30K | Q3 | Plan: launch in June, so Q2 would hold only a few weeks of sales |
   | AM Spirits / Sandstrom | $30K | Q2 | No date in the plan; a guess |
   | Noelke (WI) | $20K | Q2 | No date in the plan; a guess |

   South Carolina (launch in August) and the San Francisco / NorCal partner have no goal, so they never read Behind.
7. **AM Spirits is not in HubSpot.** Its row counts Sandstroms only. Decided: Weston adds AM Spirits in HubSpot;
   then its company ID goes into the row's metric on the page.
8. **Editing is admin-only.** Decided: it stays admin-only.

## Other things to know

- **`.env.local` stays on the test branch** (`agent1-goals`), at Weston's request. `CLAUDE.md` says how to refresh it
  from production. The production lines are kept in `.env.production-db-backup.local`.
- **Agent 2:** its folder, branch, dev server and Neon branch were not touched.
