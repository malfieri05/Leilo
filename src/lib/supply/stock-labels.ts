/**
 * Labels for KEHE stock rows: No movement (units on hand, zero weeks on hand and zero weeks on PO), how long a row has
 * been No movement across the dated report history, and KEHE data errors (Weeks on Hand equal to Quantity On Hand, so
 * KEHE's weeks are ignored).
 */

/** A No movement streak this long gets "No movement 30+ days". */
export const NO_MOVEMENT_LONG_DAYS = 30;
/** A No movement streak this long gets "At risk of KEHE discontinuation". */
export const DISCONTINUATION_RISK_DAYS = 90;
const DAY_MS = 86_400_000;

/** One DC × SKU row of one report. */
export type StockPoint = {
  reportDate: string;
  /** KeHE's timestamp as local wall time, "2026-12-23T10:42:17". */
  keheTimestamp: string;
  qtyOnHand: number | null;
  qtyOnPo: number | null;
  weeksOnHand: number | null;
  weeksOnPo: number | null;
};

export type NoMovementStreak = {
  /** The first report of the streak. */
  since: string;
  /** Days from `since` to the newest report. */
  days: number;
  /** True when the streak starts at the first report in the history, so it may be longer. */
  atLeast: boolean;
};

/** KEHE copied the quantity into Weeks on Hand: the row's KEHE weeks are ignored. */
export function isKeheDataError(point: Pick<StockPoint, "qtyOnHand" | "weeksOnHand">) {
  const weeks = point.weeksOnHand ?? 0;
  return weeks > 0 && weeks === (point.qtyOnHand ?? 0);
}

/** Units on hand with zero weeks on hand and zero weeks on PO: KEHE shows no movement for the SKU at the DC. */
export function isNoMovement(point: Pick<StockPoint, "qtyOnHand" | "weeksOnHand" | "weeksOnPo">) {
  if (isKeheDataError(point)) return false;
  return (point.qtyOnHand ?? 0) > 0 && (point.weeksOnHand ?? 0) === 0 && (point.weeksOnPo ?? 0) === 0;
}

/** Whole days between two YYYY-MM-DD dates. */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/**
 * How long the row has shown No movement, from `series` (one entry per report, oldest first; null where the report has
 * no row for the DC × SKU). Null when the newest report does not show No movement. A report with a KEHE data error
 * neither ends nor starts the streak; a report without the row ends it.
 */
export function noMovementStreak(series: (StockPoint | null)[], historyStart: string): NoMovementStreak | null {
  const latest = series.at(-1);
  if (!latest || !isNoMovement(latest)) return null;
  let since = latest.reportDate;
  // "At least" when nothing before the streak ends it: the walk reaches the first report (data errors at the start of
  // history are skipped, so the streak may be older than `since`).
  let reachedStart = true;
  for (let index = series.length - 2; index >= 0; index -= 1) {
    const point = series[index];
    if (!point || (!isKeheDataError(point) && !isNoMovement(point))) {
      reachedStart = false;
      break;
    }
    if (!isKeheDataError(point)) since = point.reportDate;
  }
  return { since, days: daysBetween(since, latest.reportDate), atLeast: reachedStart || since <= historyStart };
}

/** The label for a streak: No movement, No movement 30+ days, or At risk of KEHE discontinuation. */
export function streakLabel(streak: NoMovementStreak) {
  if (streak.days >= DISCONTINUATION_RISK_DAYS) return "At risk of KEHE discontinuation";
  if (streak.days >= NO_MOVEMENT_LONG_DAYS) return "No movement 30+ days";
  return "No movement";
}

