/**
 * ARK's own estimate of how fast each KEHE DC moves each SKU, from the dated Stock Status history, and the labels for
 * rows where KEHE shows no movement or copied a quantity into its weeks. Pure functions; the loader is
 * src/lib/supply/dc-supply-load.ts.
 *
 * Between two reports: units out = previous on hand + units received − current on hand. A receipt counts only when on
 * hand rose; its size is the drop in on PO at the same time. A PO drop with no rise in on hand is never a delivery (it
 * may be a cancellation). An interval where on hand rose with no PO drop, or that comes out negative, is skipped and
 * counted. Nothing here is scaled to match KEHE's weeks: the point is to see where KEHE's weeks may be wrong.
 */

import type { StockPoint } from "@/lib/supply/stock-labels";

export type { StockPoint } from "@/lib/supply/stock-labels";

/** Days of history the weekly movement uses, ending at the newest report. */
export const MOVEMENT_WINDOW_DAYS = 28;
/** Valid intervals in the window for High, and for Medium, confidence. */
export const HIGH_CONFIDENCE_INTERVALS = 8;
export const MEDIUM_CONFIDENCE_INTERVALS = 4;
/** ARK and KEHE weeks on hand further apart than this share of KEHE's figure get "KEHE may be off". */
export const KEHE_OFF_SHARE = 0.3;
/** Under this many ARK weeks on hand is red; up to the amber line is amber. */
export const RED_UNDER_WEEKS = 2;
export const AMBER_UP_TO_WEEKS = 4;

const DAY_MS = 86_400_000;

export type Confidence = "High" | "Medium" | "Low";

export type IntervalStatus = "valid" | "negative" | "unexplained";

export type MovementInterval = {
  from: string;
  to: string;
  days: number;
  received: number;
  /** Null when the interval is skipped. */
  unitsOut: number | null;
  status: IntervalStatus;
};

export type Movement = {
  /** Units out per week, or null when no valid interval falls in the window. */
  weekly: number | null;
  validIntervals: number;
  skippedNegative: number;
  skippedUnexplained: number;
  unitsOut: number;
  days: number;
  confidence: Confidence;
};

function stampMs(point: StockPoint) {
  return Date.parse(`${point.keheTimestamp}Z`);
}

/** Units out between each pair of consecutive reports that list the row (oldest first). */
export function movementIntervals(points: StockPoint[]): MovementInterval[] {
  const intervals: MovementInterval[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]!;
    const current = points[index]!;
    const days = (stampMs(current) - stampMs(previous)) / DAY_MS;
    const base = { from: previous.keheTimestamp, to: current.keheTimestamp, days };
    if (!(days > 0) || previous.qtyOnHand == null || current.qtyOnHand == null) {
      intervals.push({ ...base, received: 0, unitsOut: null, status: "unexplained" });
      continue;
    }
    const rise = current.qtyOnHand - previous.qtyOnHand;
    const poDrop = (previous.qtyOnPo ?? 0) - (current.qtyOnPo ?? 0);
    if (rise <= 0) {
      // No receipt: a PO drop alone may be a cancellation.
      intervals.push({ ...base, received: 0, unitsOut: -rise, status: "valid" });
      continue;
    }
    if (poDrop <= 0) {
      // On hand rose but no PO closed: the size of the receipt is unknown.
      intervals.push({ ...base, received: 0, unitsOut: null, status: "unexplained" });
      continue;
    }
    const unitsOut = previous.qtyOnHand + poDrop - current.qtyOnHand;
    intervals.push(
      unitsOut < 0
        ? { ...base, received: poDrop, unitsOut: null, status: "negative" }
        : { ...base, received: poDrop, unitsOut, status: "valid" },
    );
  }
  return intervals;
}

export function confidenceFor(validIntervals: number): Confidence {
  if (validIntervals >= HIGH_CONFIDENCE_INTERVALS) return "High";
  if (validIntervals >= MEDIUM_CONFIDENCE_INTERVALS) return "Medium";
  return "Low";
}

/**
 * Weekly movement from the intervals that start in the last MOVEMENT_WINDOW_DAYS before `latestStamp` (all of them while
 * the history is shorter): valid units out ÷ valid days × 7.
 */
export function weeklyMovement(intervals: MovementInterval[], latestStamp: string, windowDays = MOVEMENT_WINDOW_DAYS): Movement {
  // Reports land at slightly different times of day; half a day of slack keeps a report from falling just outside.
  const cutoff = Date.parse(`${latestStamp}Z`) - windowDays * DAY_MS - DAY_MS / 2;
  const inWindow = intervals.filter((interval) => Date.parse(`${interval.from}Z`) >= cutoff);
  const valid = inWindow.filter((interval) => interval.status === "valid");
  const unitsOut = valid.reduce((sum, interval) => sum + (interval.unitsOut ?? 0), 0);
  const days = valid.reduce((sum, interval) => sum + interval.days, 0);
  return {
    weekly: days > 0 ? (unitsOut / days) * 7 : null,
    validIntervals: valid.length,
    skippedNegative: inWindow.filter((interval) => interval.status === "negative").length,
    skippedUnexplained: inWindow.filter((interval) => interval.status === "unexplained").length,
    unitsOut,
    days,
    confidence: confidenceFor(valid.length),
  };
}

/**
 * Weeks of `quantity` at `weekly` units a week. "no-movement" when units sit and nothing moves; 0 when there are no
 * units (an empty DC is a shortage, moving or not); null when movement is unknown.
 */
export function arkWeeks(quantity: number, weekly: number | null): number | "no-movement" | null {
  if (weekly == null) return null;
  if (!(quantity > 0)) return 0;
  if (!(weekly > 0)) return "no-movement";
  return Math.max(quantity, 0) / weekly;
}

export type SupplyLevel = "red" | "amber" | "normal" | "none";

/** Red under 2 ARK weeks on hand, amber 2 to 4, from units on hand only (stock on PO does not hide a shortage). */
export function onHandLevel(weeksOnHand: number | "no-movement" | null): SupplyLevel {
  if (typeof weeksOnHand !== "number") return "none";
  if (weeksOnHand < RED_UNDER_WEEKS) return "red";
  if (weeksOnHand <= AMBER_UP_TO_WEEKS) return "amber";
  return "normal";
}

/**
 * True when ARK's and KEHE's weeks on hand differ by more than KEHE_OFF_SHARE of KEHE's figure, with High or Medium
 * confidence. ARK's "no movement" counts as far apart from any KEHE weeks above zero; KEHE's zero counts as far apart
 * from any ARK weeks above zero. Never for a KEHE data error row or a row with nothing on hand.
 */
export function keheMayBeOff(input: {
  arkWeeksOnHand: number | "no-movement" | null;
  keheWeeksOnHand: number | null;
  onHand: number;
  confidence: Confidence;
}) {
  if (input.confidence === "Low" || input.keheWeeksOnHand == null || input.arkWeeksOnHand == null) return false;
  if (!(input.onHand > 0)) return false;
  if (input.arkWeeksOnHand === "no-movement") return input.keheWeeksOnHand > 0;
  if (input.keheWeeksOnHand === 0) return input.arkWeeksOnHand > 0;
  return Math.abs(input.arkWeeksOnHand - input.keheWeeksOnHand) / input.keheWeeksOnHand > KEHE_OFF_SHARE;
}
