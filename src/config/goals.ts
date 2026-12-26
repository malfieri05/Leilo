/** Goals page settings (`/goals`). The goals themselves live in the database and are edited on the page. */

/**
 * The year the goals are for. Baselines are the year before. Move it to the next year before Dec 31 of this one: the
 * warm-up saves the year-end customer count only on Dec 31 of the year before GOAL_YEAR.
 */
export const GOAL_YEAR = 2027;

/**
 * Who may edit goals. "admin" is the admin switch on the Users page. Add "member" to let everyone who can sign in edit.
 * A new role needs a case in `mayEditGoals` (src/lib/goals/access.ts).
 */
export type GoalEditorRole = "admin" | "member";
export const GOAL_EDITOR_ROLES: readonly GoalEditorRole[] = ["admin"];

/** Pace chip: actual ÷ expected to date. */
export const PACE_AHEAD = 1.05;
export const PACE_ON = 0.95;

/** Parts match their total within this share of the total, so rounded goals ($5.999M of $6.00M) count as a match. */
export const SUM_TOLERANCE = 0.001;

/** Plan check: customer goal × revenue-per-customer goal is green within this share of the total revenue goal. */
export const PLAN_CHECK_TOLERANCE = 0.01;

/**
 * A line follows its own 2026 months only when at least this many of them had revenue. Below that (a distributor that
 * ordered twice), the year's total is spread evenly, or most months would expect $0.
 */
export const SEASONAL_MONTHS = 9;

/** Order tags that mark where a Direct order came from. Anything else is the wholesale site and other. */
export const DIRECT_SOURCES = [
  { id: "airgoods", label: "Airgoods", tag: "airgoods" },
  { id: "reprally", label: "RepRally", tag: "reprally" },
] as const;
export const DIRECT_REST = { id: "wholesale", label: "Wholesale site and other Direct" } as const;

/** Chains with their own revenue and KEHE fill rate metrics, by the parent company's HubSpot ID. */
export const GOAL_RETAILERS = [{ id: "15195833782", label: "Sprouts" }] as const;

/** Day-180 reorder rate: locations whose first Direct order was this many days ago, so each had its full 180 days. */
export const DAY_180_COHORT = { from: 545, to: 180, within: 180 } as const;

/** PODs count SKUs bought in this many days, as on the Accounts pages. */
export const POD_WINDOW_DAYS = 90;

/** A saved customer count can stand in for Dec 31 when it is at most this many days older. */
export const SNAPSHOT_MAX_AGE_DAYS = 14;
