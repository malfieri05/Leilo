import { PACE_AHEAD, PACE_ON, SEASONAL_MONTHS } from "@/config/goals";

/** Pace math for the Goals page. Dates are ISO days; "expected" is what the goal needs by the end of that day. */

export type PaceStatus = "ahead" | "on" | "behind";

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** How much of each month (1 to 12) has passed by the end of `day`: 0, 1 or the share of days. */
export function monthShares(year: number, day: string): number[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (day.slice(0, 7) > key) return 1;
    if (day.slice(0, 7) < key) return 0;
    return Number(day.slice(8, 10)) / daysInMonth(year, month);
  });
}

const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);
const toDate = (months: readonly number[], shares: readonly number[]) => months.reduce((sum, value, index) => sum + value * shares[index], 0);

/**
 * Twelve equal months whose growth rises in a straight line from half the average in January, as shares of the year's
 * gain. Used where there are no 2026 months to grow from, and for counts.
 */
export const BACK_WEIGHTED: readonly number[] = (() => {
  // January is 1/2 of the average month; the slope makes the twelve add up to 1.
  const slope = 6 / 66;
  return Array.from({ length: 12 }, (_, index) => (0.5 + slope * index) / 12);
})();

/** The months a line grows from: its own when it sells most of the year, otherwise its total spread evenly. */
export function baselineMonths(months: readonly number[]): number[] {
  const year = total(months);
  return months.filter((value) => value > 0).length >= SEASONAL_MONTHS ? [...months] : months.map(() => year / 12);
}

/**
 * What each month needs for the year to reach `goal`: last year's month × (1 + g). g starts at half the annual growth
 * in January and rises by the same step every month; the step is solved so the twelve add up to the goal.
 */
export function rampedMonths(lastYear: readonly number[], goal: number): number[] {
  const months = baselineMonths(lastYear);
  const base = total(months);
  if (base <= 0) return BACK_WEIGHTED.map((share) => share * goal);
  const january = (goal / base - 1) / 2;
  const weight = months.reduce((sum, value, index) => sum + value * index, 0);
  const step = weight > 0 ? (goal - base - base * january) / weight : 0;
  // A goal far below last year would push the last months under zero. Those shrink by the same rate every month.
  if (1 + january + step * 11 < 0) return months.map((value) => (value * goal) / base);
  return months.map((value, index) => value * (1 + january + step * index));
}

export function expectedRevenue(lastYear: readonly number[], goal: number, year: number, day: string) {
  return toDate(rampedMonths(lastYear, goal), monthShares(year, day));
}

/** Finished quarters in full, plus the running quarter's share of days. */
export function expectedFromQuarters(targets: readonly number[], year: number, day: string) {
  return targets.reduce((sum, target, index) => {
    const start = Date.UTC(year, index * 3, 1);
    const end = Date.UTC(year, index * 3 + 3, 1);
    const passed = Date.parse(`${day}T00:00:00Z`) + 86_400_000;
    return sum + target * Math.min(1, Math.max(0, (passed - start) / (end - start)));
  }, 0);
}

/** A year-end count (or rate): from where it started to the goal, along the same back-weighted curve. */
export function expectedLevel(start: number, goal: number, year: number, day: string) {
  return start + (goal - start) * toDate(BACK_WEIGHTED, monthShares(year, day));
}

/** Actual ÷ expected, turned over when a lower number is better. Null when nothing is expected yet. */
export function paceRatio(actual: number, expected: number, lowerIsBetter = false): number | null {
  if (lowerIsBetter) return actual > 0 ? expected / actual : expected >= 0 ? Infinity : null;
  return expected > 0 ? actual / expected : null;
}

export function paceStatus(ratio: number): PaceStatus {
  // Rounded first, so a ratio that reads 95% or 105% gets the chip for 95% or 105%.
  const shown = Math.round(ratio * 1000) / 1000;
  return shown >= PACE_AHEAD ? "ahead" : shown >= PACE_ON ? "on" : "behind";
}
