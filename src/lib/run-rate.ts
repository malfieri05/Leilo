/**
 * Run rate: a location's average monthly revenue. One definition for the whole app; every page that shows an average
 * monthly revenue, revenue per location or revenue at risk uses these functions or the SQL below, which computes the
 * same thing.
 *
 * - Revenue is paid retailer revenue at the LOCATION (the HubSpot company on the order), all channels. Distributors and
 *   sub-distributors are not locations.
 * - Established (first paid order on or before the first day of the 12-full-month window): revenue in the prior 12 full
 *   calendar months ÷ 12. A location that stopped ordering is still divided by 12.
 * - Newer: all revenue from the first paid order through the as-of date ÷ max(1, days since the first order ÷ 30.44).
 *   A brand-new store's first order is its starting monthly average.
 * - Under 60 days since the first paid order the rate is shown, labeled "Too early", and left out of every average.
 * - Annual = monthly × 12. A channel page uses the same math with only that channel's revenue and first order.
 *
 * Averages (a parent's locations, a territory) count a location when it is not too early and its run rate is above 0.
 * A location whose last order is older than its window has a run rate of 0: it is a past customer, not a store with
 * low sales, so it is left out of averages too.
 */

export const TOO_EARLY_DAYS = 60;
export const DAYS_PER_MONTH = 30.44;
export const WINDOW_MONTHS = 12;

export type RunRateWindow = {
  /** First day of the 12 full calendar months before the as-of month. */
  from: string;
  /** Last day of the month before the as-of month. */
  to: string;
};

export type RunRateBasis = "established" | "newer";

export type RunRate = {
  monthly: number;
  annual: number;
  basis: RunRateBasis;
  /** Established: 12. Newer: max(1, days since the first order ÷ 30.44). */
  months: number;
  /** Established: the 12 full months. Newer: the first order through the as-of date. */
  from: string;
  to: string;
  firstOrder: string;
  daysAsCustomer: number;
  tooEarly: boolean;
};

export type RunRateInput = {
  /** First paid order on or before `asOf`. */
  firstOrder: string | null;
  asOf: string;
  /** Paid revenue inside `runRateWindow(asOf)`. */
  revenueWindow: number;
  /** Paid revenue from the first order through `asOf`. */
  revenueToDate: number;
};

/** The prior 12 full calendar months before the month of `asOf`. */
export function runRateWindow(asOf: string): RunRateWindow {
  const [year, month] = asOf.slice(0, 10).split("-").map(Number);
  const end = new Date(Date.UTC(year, month - 1, 0));
  const start = new Date(Date.UTC(year - 1, month - 1, 1));
  return { from: iso(start), to: iso(end) };
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

/** A location's run rate, or null when it has no paid order by `asOf`. */
export function locationRunRate(input: RunRateInput): RunRate | null {
  const first = input.firstOrder?.slice(0, 10);
  if (!first || first > input.asOf) return null;
  const window = runRateWindow(input.asOf);
  const daysAsCustomer = daysBetween(first, input.asOf);
  const tooEarly = daysAsCustomer < TOO_EARLY_DAYS;
  if (first <= window.from) {
    const monthly = Math.max(0, input.revenueWindow) / WINDOW_MONTHS;
    return { monthly, annual: monthly * 12, basis: "established", months: WINDOW_MONTHS, from: window.from, to: window.to, firstOrder: first, daysAsCustomer, tooEarly };
  }
  const months = Math.max(1, daysAsCustomer / DAYS_PER_MONTH);
  const monthly = Math.max(0, input.revenueToDate) / months;
  return { monthly, annual: monthly * 12, basis: "newer", months, from: first, to: input.asOf, firstOrder: first, daysAsCustomer, tooEarly };
}

/** Whether a location's run rate goes into averages. */
export function countsInAverage(rate: Pick<RunRate, "monthly" | "tooEarly"> | null | undefined) {
  return rate != null && !rate.tooEarly && rate.monthly > 0;
}

export type RunRateAverage = {
  /** Mean monthly run rate of the counted locations; null when none count. */
  monthly: number | null;
  annual: number | null;
  /** Locations in the mean. */
  counted: number;
  /** Locations under 60 days, shown but not in the mean. */
  tooEarly: number;
  /** Locations with no revenue in their window (past customers), not in the mean. */
  noRecentRevenue: number;
};

/** Mean of the locations' run rates, leaving out too-early locations and those with nothing in their window. */
export function averageRunRate(rates: readonly (Pick<RunRate, "monthly" | "tooEarly"> | null | undefined)[]): RunRateAverage {
  let sum = 0;
  let counted = 0;
  let tooEarly = 0;
  let noRecentRevenue = 0;
  for (const rate of rates) {
    if (!rate) continue;
    if (rate.tooEarly) tooEarly += 1;
    else if (!(rate.monthly > 0)) noRecentRevenue += 1;
    else {
      sum += rate.monthly;
      counted += 1;
    }
  }
  const monthly = counted ? sum / counted : null;
  return { monthly, annual: monthly == null ? null : monthly * 12, counted, tooEarly, noRecentRevenue };
}

/**
 * A self-distribution chain orders for its stores, so the chain's run rate (all its revenue, from its first order) is
 * shared evenly across its active locations instead of being credited to the store the orders sit on.
 */
export function selfDistributionStoreRate(chain: RunRate | null, activeLocations: number): RunRate | null {
  if (!chain || !(activeLocations > 0)) return chain;
  const monthly = chain.monthly / activeLocations;
  return { ...chain, monthly, annual: monthly * 12 };
}

/** Label for the window a run rate used. */
export function runRateWindowLabel(rate: Pick<RunRate, "basis" | "from" | "to" | "months">) {
  if (rate.basis === "established") return `Last 12 full months (${monthLabel(rate.from)} to ${monthLabel(rate.to)}) ÷ 12`;
  return `Since first order (${dayLabel(rate.from)}) ÷ ${rate.months.toFixed(1)} months`;
}

/* ---------- SQL: the same math, for lists that sort and page in the database ---------- */

/**
 * Aggregates over paid order rows (`alias.ship_date`, `alias.revenue`) that `runRateSql` needs. Use inside a GROUP BY.
 * `asOf`, `from`, `to` are bound date parameters (`$n`), from `runRateWindow`.
 */
export function runRateInputsSql(alias: string, slots: { asOf: string; from: string; to: string }, prefix = "rr") {
  return `MIN(${alias}.ship_date) FILTER (WHERE ${alias}.ship_date <= ${slots.asOf}::date) AS ${prefix}_first,
           COALESCE(SUM(${alias}.revenue) FILTER (WHERE ${alias}.ship_date >= ${slots.from}::date AND ${alias}.ship_date <= ${slots.to}::date), 0) AS ${prefix}_window,
           COALESCE(SUM(${alias}.revenue) FILTER (WHERE ${alias}.ship_date <= ${slots.asOf}::date), 0) AS ${prefix}_to_date`;
}

/** Monthly run rate from the three aggregates; NULL when there is no first order. Same as `locationRunRate`. */
export function runRateSql(cols: { first: string; window: string; toDate: string }, slots: { asOf: string; from: string }) {
  return `CASE
      WHEN ${cols.first} IS NULL THEN NULL
      WHEN ${cols.first} <= ${slots.from}::date THEN GREATEST(${cols.window}, 0)::float8 / ${WINDOW_MONTHS}
      ELSE GREATEST(${cols.toDate}, 0)::float8 / GREATEST(1, (${slots.asOf}::date - ${cols.first})::float8 / ${DAYS_PER_MONTH})
    END`;
}

/** True when the first order is under 60 days before the as-of date. */
export function tooEarlySql(first: string, asOfSlot: string) {
  return `(${first} IS NOT NULL AND (${asOfSlot}::date - ${first}) < ${TOO_EARLY_DAYS})`;
}

/** A run rate read back from SQL columns (`rr_first`, `rr_window`, `rr_to_date`). */
export function runRateFromRow(row: Record<string, unknown>, asOf: string, prefix = "rr"): RunRate | null {
  return locationRunRate({
    firstOrder: dateText(row[`${prefix}_first`]),
    asOf,
    revenueWindow: Number(row[`${prefix}_window`] ?? 0) || 0,
    revenueToDate: Number(row[`${prefix}_to_date`] ?? 0) || 0,
  });
}

/** A location's run rate from `runRateCtes` columns (`rr_as_of`, `rr_first`, `rr_window`, `rr_to_date`, `rr_share`). */
export function locationRunRateFromRow(row: Record<string, unknown>): (RunRate & { selfDistribution: boolean; share: number }) | null {
  const asOf = dateText(row.rr_as_of);
  if (!asOf) return null;
  const share = Math.max(1, Number(row.rr_share ?? 1) || 1);
  const rate = selfDistributionStoreRate(runRateFromRow(row, asOf), share);
  return rate ? { ...rate, selfDistribution: row.rr_self === true, share } : null;
}

/**
 * A parent's run rate. A self-distribution chain has its own run rate (`chain`); any other parent has the average of its
 * locations, with how many counted and how many were too early.
 */
export type ParentRunRate = {
  monthly: number | null;
  annual: number | null;
  /** No location counts yet, and the figure is the average of too-early locations. */
  tooEarly: boolean;
  counted: number;
  tooEarlyCount: number;
  /** Self-distribution chain: the chain's own run rate, shared across its stores. */
  chain: RunRate | null;
};

export function parentRunRateFromRow(row: Record<string, unknown>): ParentRunRate {
  const asOf = dateText(row.rr_as_of);
  const chain = row.rr_self === true && asOf ? runRateFromRow(row, asOf) : null;
  const value = row.rr_monthly;
  const monthly = chain ? chain.monthly : value == null ? null : Number(value);
  return {
    monthly: monthly != null && Number.isFinite(monthly) ? monthly : null,
    annual: monthly != null && Number.isFinite(monthly) ? monthly * 12 : null,
    tooEarly: chain ? chain.tooEarly : row.rr_too_early === true,
    counted: Number(row.rr_counted ?? 0) || 0,
    tooEarlyCount: Number(row.rr_too_early_count ?? 0) || 0,
    chain,
  };
}

function dateText(value: unknown) {
  if (value instanceof Date) return iso(value);
  return typeof value === "string" && value ? value.slice(0, 10) : null;
}

function iso(date: Date) {
  return date.toISOString().slice(0, 10);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthLabel(day: string) {
  const [year, month] = day.split("-").map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

function dayLabel(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return `${MONTHS[month - 1]} ${date}, ${year}`;
}
