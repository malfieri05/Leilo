/**
 * ARK's own estimate of how fast each KEHE DC moves each SKU, from the dated Stock Status history, and the labels for
 * rows where KEHE shows no movement or copied a quantity into its weeks. Pure functions; the loader is
 * src/lib/supply/dc-supply-load.ts.
 *
 * Between two reports: units out = previous on hand + units received − current on hand. A receipt counts only when on
 * hand rose; its size is the drop in on PO at the same time. A PO drop with no rise in on hand is never a delivery (it
 * may be a cancellation). When on hand rose with no PO drop, or by more than the PO drop, the receipt's size is
 * unknown: that interval's units out are estimated from the same DC × SKU's rate over the nearest measured intervals,
 * and it is counted as estimated. Only an interval with no usable numbers, or a row with no measured interval at all,
 * is skipped. Nothing here is scaled to match KEHE's weeks: the point is to see where KEHE's weeks may be wrong.
 */

import type { StockPoint } from "@/lib/supply/stock-labels";
import { KEHE_PO_ROUNDING_UNITS as PO_ROUNDING_UNITS } from "@/config/kehe-po";

export type { StockPoint } from "@/lib/supply/stock-labels";

/** Days of history the weekly movement uses, ending at the newest report. */
export const MOVEMENT_WINDOW_DAYS = 28;
/** Measured intervals on each side an estimated interval takes its rate from. */
export const NEAREST_MEASURED_INTERVALS = 2;
/** Measured (not estimated) intervals in the window for High, and for Medium, confidence. */
export const HIGH_CONFIDENCE_INTERVALS = 8;
export const MEDIUM_CONFIDENCE_INTERVALS = 4;
/** ARK and KEHE weeks on hand further apart than this share of KEHE's figure get "KEHE may be off". */
export const KEHE_OFF_SHARE = 0.3;
/** Under this many ARK weeks on hand is red; up to the amber line is amber. */
export const RED_UNDER_WEEKS = 2;
export const AMBER_UP_TO_WEEKS = 4;

const DAY_MS = 86_400_000;

export type Confidence = "High" | "Medium" | "Low";

/**
 * valid: measured. estimated: the receipt size is unknown, so units out come from the nearest measured rate.
 * negative / unexplained: skipped (no measured interval to take a rate from, or no usable numbers).
 */
export type IntervalStatus = "valid" | "estimated" | "negative" | "unexplained";

export type MovementInterval = {
  from: string;
  to: string;
  days: number;
  /** Current on hand − previous on hand. */
  rise: number;
  received: number;
  /** Null when the interval is skipped. Estimated intervals carry their estimate. */
  unitsOut: number | null;
  status: IntervalStatus;
  /** On hand rose by more than any PO drop explains, so the receipt's size is unknown. */
  receiptUnknown?: boolean;
  /** Units received are the KEHE PO deliveries matched in the interval. */
  fromPos?: boolean;
  /** The POs did not explain the interval, so the earlier logic was used, as an estimate. */
  fallback?: boolean;
};

export type Movement = {
  /** Units out per week, or null when no measured or estimated interval falls in the window. */
  weekly: number | null;
  validIntervals: number;
  estimatedIntervals: number;
  skippedNegative: number;
  skippedUnexplained: number;
  unitsOut: number;
  days: number;
  confidence: Confidence;
};

function stampMs(point: StockPoint) {
  return Date.parse(`${point.keheTimestamp}Z`);
}

/** What the KEHE PO matching found for one interval: whether it explained the On PO change, and units delivered. */
export type IntervalReceipt = { explained: boolean; delivered: number };

/** Receipts keyed by the interval's report stamps. */
export function receiptKey(from: string, to: string) {
  return `${from}|${to}`;
}

/**
 * Units out between each pair of consecutive reports that list the row (oldest first).
 *
 * With `receipts` from the KEHE PO matching, an interval whose On PO change HubSpot POs explain uses the matched
 * deliveries as units received: units out = previous on hand + delivered − current on hand. The earlier logic (a
 * receipt is the PO drop when on hand rose) is kept only for intervals the POs do not explain, and those count as
 * estimated, never measured.
 */
export function movementIntervals(points: StockPoint[], receipts?: ReadonlyMap<string, IntervalReceipt>): MovementInterval[] {
  const measured = measuredIntervals(points);
  if (!receipts) return estimateUnknownReceipts(measured);
  return estimateUnknownReceipts(
    measured.map((interval, index) => fromPoReceipt(interval, points[index]!, points[index + 1]!, receipts.get(receiptKey(interval.from, interval.to)))),
  );
}

/** An interval measured from the PO matching, or the earlier logic's result marked estimated. */
function fromPoReceipt(interval: MovementInterval, previous: StockPoint, current: StockPoint, receipt: IntervalReceipt | undefined): MovementInterval {
  if (receipt?.explained && interval.days > 0 && previous.qtyOnHand != null && current.qtyOnHand != null) {
    const unitsOut = previous.qtyOnHand + receipt.delivered - current.qtyOnHand;
    if (unitsOut >= -PO_ROUNDING_UNITS) {
      return { ...interval, received: receipt.delivered, unitsOut: Math.max(0, unitsOut), status: "valid", receiptUnknown: false, fromPos: true };
    }
  }
  // Not explained by the POs: the earlier logic, as an estimate.
  if (interval.status === "valid") return { ...interval, status: "estimated", fallback: true };
  return { ...interval, fallback: true };
}

/** Where on hand rose with no matching PO drop (or more than it), units out = rate of the nearest measured intervals. */
function estimateUnknownReceipts(intervals: MovementInterval[]): MovementInterval[] {
  return intervals.map((interval, index) => {
    if (!interval.receiptUnknown) return interval;
    const rate = nearestRate(intervals, index);
    if (rate == null) return interval;
    const unitsOut = rate * interval.days;
    return {
      ...interval,
      unitsOut,
      received: interval.rise + unitsOut,
      status: "estimated" as const,
    };
  });
}

/**
 * Units a day over up to NEAREST_MEASURED_INTERVALS measured intervals on each side of `index`, taken only from within
 * MOVEMENT_WINDOW_DAYS of it, so an old reading never stands in for recent movement.
 */
function nearestRate(intervals: MovementInterval[], index: number): number | null {
  const picked: MovementInterval[] = [];
  const here = Date.parse(`${intervals[index]!.from}Z`);
  const near = (interval: MovementInterval) => Math.abs(Date.parse(`${interval.from}Z`) - here) <= MOVEMENT_WINDOW_DAYS * DAY_MS;
  for (const step of [-1, 1]) {
    let found = 0;
    for (let at = index + step; at >= 0 && at < intervals.length && found < NEAREST_MEASURED_INTERVALS; at += step) {
      if (!near(intervals[at]!)) break;
      if (intervals[at]!.status === "valid") {
        picked.push(intervals[at]!);
        found += 1;
      }
    }
  }
  const days = picked.reduce((sum, interval) => sum + interval.days, 0);
  if (!(days > 0)) return null;
  return picked.reduce((sum, interval) => sum + (interval.unitsOut ?? 0), 0) / days;
}

function measuredIntervals(points: StockPoint[]): MovementInterval[] {
  const intervals: MovementInterval[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]!;
    const current = points[index]!;
    const days = (stampMs(current) - stampMs(previous)) / DAY_MS;
    if (!(days > 0) || previous.qtyOnHand == null || current.qtyOnHand == null) {
      intervals.push({ from: previous.keheTimestamp, to: current.keheTimestamp, days, rise: 0, received: 0, unitsOut: null, status: "unexplained" });
      continue;
    }
    const rise = current.qtyOnHand - previous.qtyOnHand;
    const base = { from: previous.keheTimestamp, to: current.keheTimestamp, days, rise };
    const poDrop = (previous.qtyOnPo ?? 0) - (current.qtyOnPo ?? 0);
    if (rise <= 0) {
      // No receipt: a PO drop alone may be a cancellation.
      intervals.push({ ...base, received: 0, unitsOut: -rise, status: "valid" });
      continue;
    }
    if (poDrop <= 0) {
      // On hand rose but no PO closed: the size of the receipt is unknown, so units out are estimated afterwards.
      intervals.push({ ...base, received: 0, unitsOut: null, status: "unexplained", receiptUnknown: true });
      continue;
    }
    const unitsOut = previous.qtyOnHand + poDrop - current.qtyOnHand;
    intervals.push(
      unitsOut < 0
        ? // More arrived than the PO drop shows: the receipt's size is unknown too.
          { ...base, received: poDrop, unitsOut: null, status: "negative", receiptUnknown: true }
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
 * the history is shorter): measured and estimated units out ÷ their days × 7. Confidence counts measured intervals
 * only, so estimated ones never raise it.
 */
export function weeklyMovement(intervals: MovementInterval[], latestStamp: string, windowDays = MOVEMENT_WINDOW_DAYS): Movement {
  // Reports land at slightly different times of day; half a day of slack keeps a report from falling just outside.
  const cutoff = Date.parse(`${latestStamp}Z`) - windowDays * DAY_MS - DAY_MS / 2;
  const inWindow = intervals.filter((interval) => Date.parse(`${interval.from}Z`) >= cutoff);
  const valid = inWindow.filter((interval) => interval.status === "valid");
  const estimated = inWindow.filter((interval) => interval.status === "estimated");
  const counted = [...valid, ...estimated];
  const unitsOut = counted.reduce((sum, interval) => sum + (interval.unitsOut ?? 0), 0);
  const days = counted.reduce((sum, interval) => sum + interval.days, 0);
  return {
    weekly: days > 0 ? (unitsOut / days) * 7 : null,
    validIntervals: valid.length,
    estimatedIntervals: estimated.length,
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
