import {
  movementIntervals,
  weeklyMovement,
  type MovementInterval,
} from "@/lib/supply/dc-movement";
import type { DcSkuRow, HistoryRow } from "@/lib/supply/dc-supply";
import { receiptsOf, type DcSkuPoMatch } from "@/lib/supply/kehe-po-match";

/**
 * The network method check: ARK's estimated units out across every KEHE DC against KEHE units shipped to stores (from
 * the KEHE sales orders ARK already has) in the same sales weeks. KEHE does not say which DC serves each store, so this
 * checks the method at network level only, and never adjusts the estimates.
 */

/** KEHE units shipped to stores for one UPC in one sales week (KEHE weeks end on Saturday). */
export type ShippedWeek = { upc: string; weekEnding: string; units: number };

export type MethodCheckWeek = { weekEnding: string; ark: number; actual: number };
export type MethodCheckSku = { upc: string; sku: string; ark: number; actual: number };

export type MethodCheck = {
  weeks: MethodCheckWeek[];
  bySku: MethodCheckSku[];
  ark: number;
  actual: number;
  /** The newest KEHE sales week loaded. */
  salesThrough: string | null;
};

/** (ARK − actual) ÷ actual, or null when nothing shipped. */
export function percentDifference(ark: number, actual: number) {
  return actual > 0 ? (ark - actual) / actual : null;
}

const DAY_MS = 86_400_000;

/**
 * Units out of each interval spread evenly over its time, summed per day ("YYYY-MM-DD" → units), for the method check.
 * Skipped intervals use `weeklyFill` (the row's weekly movement) for their time instead, or add nothing when it is null.
 */
export function dailyUnitsOut(intervals: MovementInterval[], weeklyFill: number | null): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const interval of intervals) {
    const start = Date.parse(`${interval.from}Z`);
    const end = Date.parse(`${interval.to}Z`);
    if (!(end > start)) continue;
    const perMs =
      interval.unitsOut != null ? interval.unitsOut / (end - start) : weeklyFill != null ? weeklyFill / 7 / DAY_MS : null;
    if (perMs == null) continue;
    for (let dayStart = Math.floor(start / DAY_MS) * DAY_MS; dayStart < end; dayStart += DAY_MS) {
      const overlap = Math.min(end, dayStart + DAY_MS) - Math.max(start, dayStart);
      if (overlap <= 0) continue;
      const day = new Date(dayStart).toISOString().slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + perMs * overlap);
    }
  }
  return byDay;
}

/** Daily units out per DC × SKU row, from every pair of consecutive reports listing it. */
function rowDailyUnits(history: HistoryRow[], latestStamp: string, matches?: ReadonlyMap<string, DcSkuPoMatch>) {
  const series = new Map<string, HistoryRow[]>();
  for (const row of history) {
    if (row.rowKind !== "sku") continue;
    const key = `${row.dcCode}|${row.upc}`;
    const list = series.get(key) ?? [];
    list.push(row);
    series.set(key, list);
  }
  return [...series.values()].map((points) => {
    const sorted = [...points].sort((a, b) => a.keheTimestamp.localeCompare(b.keheTimestamp));
    const intervals = movementIntervals(sorted, receiptsOf(matches?.get(`${sorted[0]!.dcCode}|${sorted[0]!.upc}`)));
    return { upc: sorted[0]!.upc, byDay: dailyUnitsOut(intervals, weeklyMovement(intervals, latestStamp).weekly) };
  });
}

function latestWeek(shipped: ShippedWeek[]) {
  return shipped.reduce<string | null>((latest, row) => (!latest || row.weekEnding > latest ? row.weekEnding : latest), null);
}

/** The Saturday that ends the Sunday-to-Saturday week holding `day` (YYYY-MM-DD). */
export function saturdayOf(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  return addDays(day, (6 - date.getUTCDay() + 7) % 7);
}

function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * ARK's estimated units out against KEHE units shipped to stores, for each sales week the stock history fully covers
 * (Sunday 00:00 after the first report through Saturday before the last). Only UPCs in the stock reports count on
 * either side. Nothing here feeds back into the estimate.
 */
export function methodCheck(
  history: HistoryRow[],
  shippedRows: ShippedWeek[],
  rows: DcSkuRow[],
  matches?: ReadonlyMap<string, DcSkuPoMatch>,
): MethodCheck {
  // KEHE weeks end on Saturday. Every ship date so far is one, but a stray mid-week date would make two overlapping
  // windows, so each is moved to the Saturday that ends its week.
  const shipped = shippedRows.map((row) => ({ ...row, weekEnding: saturdayOf(row.weekEnding) }));
  const stamps = [...new Set(history.map((row) => row.keheTimestamp))].sort();
  const firstStamp = stamps[0];
  const latestStamp = stamps.at(-1);
  if (!firstStamp || !latestStamp) return { weeks: [], bySku: [], ark: 0, actual: 0, salesThrough: latestWeek(shipped) };
  const daily = rowDailyUnits(history, latestStamp, matches);
  const upcs = new Set(rows.map((row) => row.upc));
  const skuName = new Map(rows.map((row) => [row.upc, row.sku]));
  const firstDay = firstStamp.slice(0, 10);
  const lastDay = latestStamp.slice(0, 10);
  const weeks = [...new Set(shipped.map((row) => row.weekEnding))]
    .filter((weekEnding) => addDays(weekEnding, -6) > firstDay && weekEnding < lastDay)
    .sort();
  const weekSet = new Set(weeks);
  const arkByUpcWeek = new Map<string, number>();
  for (const { upc, byDay } of daily) {
    // Both sides cover the same UPCs: the ones in the newest report, as listed per SKU below.
    if (!upcs.has(upc)) continue;
    for (const weekEnding of weeks) {
      let units = 0;
      for (let offset = 0; offset < 7; offset += 1) units += byDay.get(addDays(weekEnding, -offset)) ?? 0;
      const key = `${upc}|${weekEnding}`;
      arkByUpcWeek.set(key, (arkByUpcWeek.get(key) ?? 0) + units);
    }
  }
  const actualByUpcWeek = new Map<string, number>();
  for (const row of shipped) {
    if (!weekSet.has(row.weekEnding) || !upcs.has(row.upc)) continue;
    const key = `${row.upc}|${row.weekEnding}`;
    actualByUpcWeek.set(key, (actualByUpcWeek.get(key) ?? 0) + row.units);
  }
  const sum = (map: Map<string, number>, match: (upc: string, week: string) => boolean) => {
    let total = 0;
    for (const [key, value] of map) {
      const [upc, week] = key.split("|") as [string, string];
      if (match(upc, week)) total += value;
    }
    return total;
  };
  const weekRows = weeks.map((weekEnding) => ({
    weekEnding,
    ark: sum(arkByUpcWeek, (_, week) => week === weekEnding),
    actual: sum(actualByUpcWeek, (_, week) => week === weekEnding),
  }));
  const bySku = [...upcs]
    .map((upc) => ({
      upc,
      sku: skuName.get(upc) ?? upc,
      ark: sum(arkByUpcWeek, (value) => value === upc),
      actual: sum(actualByUpcWeek, (value) => value === upc),
    }))
    .sort((a, b) => b.actual - a.actual || a.sku.localeCompare(b.sku));
  return {
    weeks: weekRows,
    bySku: weeks.length ? bySku : [],
    ark: weekRows.reduce((total, week) => total + week.ark, 0),
    actual: weekRows.reduce((total, week) => total + week.actual, 0),
    salesThrough: latestWeek(shipped),
  };
}
