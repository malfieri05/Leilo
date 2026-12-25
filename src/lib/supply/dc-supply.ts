import { shortStockSkuName, stockDcLabel } from "@/lib/kehe-stock-labels";
import {
  arkWeeks,
  keheMayBeOff,
  movementIntervals,
  onHandLevel,
  weeklyMovement,
  type Confidence,
  type SupplyLevel,
} from "@/lib/supply/dc-movement";
import {
  isKeheDataError,
  isNoMovement,
  noMovementStreak,
  streakLabel,
  DISCONTINUATION_RISK_DAYS,
  NO_MOVEMENT_LONG_DAYS,
  type NoMovementStreak,
  type StockPoint,
} from "@/lib/supply/stock-labels";
import { KEHE_PO_DELIVERED_STAGE, KEHE_PO_LEAD_DAYS } from "@/config/kehe-po";
import { keheDcName } from "@/lib/sources/kehe/dc";
import type { KehePo } from "@/lib/supply/kehe-po";
import { daysBetween, poSegments, receiptsOf, type DcSkuPoMatch } from "@/lib/supply/kehe-po-match";
import { buildKehePoReport, openKehePos, type KehePoReport, type RowOpenPo } from "@/lib/supply/kehe-po-report";

/** One saved row of kehe_stock_history. */
export type HistoryRow = StockPoint & {
  dcCode: string;
  dcName: string;
  rowKind: "sku" | "subtotal";
  upc: string;
  description: string | null;
  qtyOnSalesOrder: number | null;
};

export type DcFlag = "no-movement" | "no-movement-30" | "discontinuation" | "data-error" | "kehe-off" | "runs-out";

export const DC_FLAG_LABELS: Record<DcFlag, string> = {
  "no-movement": "No movement",
  "no-movement-30": "No movement 30+ days",
  discontinuation: "At risk of KEHE discontinuation",
  "data-error": "KEHE data error",
  "kehe-off": "KEHE may be off",
  "runs-out": "Runs out before PO arrives",
};

export type DcSkuRow = {
  dcCode: string;
  dcLabel: string;
  upc: string;
  sku: string;
  description: string;
  onHand: number;
  onPo: number;
  onSalesOrder: number;
  weekly: number | null;
  arkWeeksOnHand: number | "no-movement" | null;
  arkWeeksOnPo: number | "no-movement" | null;
  /** Null on a KEHE data error row: KEHE copied the quantity into its weeks. */
  keheWeeksOnHand: number | null;
  keheWeeksOnPo: number | null;
  /** ARK weeks on hand − KEHE weeks on hand, when both are numbers. */
  difference: number | null;
  confidence: Confidence;
  validIntervals: number;
  estimatedIntervals: number;
  skippedIntervals: number;
  streak: NoMovementStreak | null;
  /** The streak's label, or null when the row is not No movement. */
  streakText: string | null;
  flags: DcFlag[];
  level: SupplyLevel;
  /** Open HubSpot KEHE PO lines for the DC × SKU, earliest expected arrival first. */
  openPos: RowOpenPo[];
  /** The earliest expected arrival among them, or null with none on order. */
  nextDelivery: RowOpenPo | null;
  /** Set from today after the cache: ARK weeks on hand end before the earliest expected arrival. Null with nothing on order or no estimate. */
  runsOutBeforeDelivery: boolean | null;
};

export type DcTotal = {
  dcCode: string;
  dcLabel: string;
  /** KEHE's own DC subtotal weeks, or null when the report has no subtotal for the DC. */
  keheWeeksOnHand: number | null;
  keheWeeksOnPo: number | null;
};

export type DcSupplyReport = {
  reportDates: string[];
  historyStart: string | null;
  latestDate: string | null;
  latestStamp: string | null;
  sourceFile: string | null;
  missingDays: string[];
  rows: DcSkuRow[];
  dcTotals: DcTotal[];
  intervals: { valid: number; estimated: number; skippedNegative: number; skippedUnexplained: number };
  /** KEHE POs matched to the stock reports; null when the POs were not loaded. */
  po: KehePoReport | null;
};

/** Every DC × SKU row in the newest report, with ARK's estimate and the labels. */
export function buildDcSupply(
  history: HistoryRow[],
  options: { missingDays?: string[]; sourceFile?: string | null; matches?: ReadonlyMap<string, DcSkuPoMatch>; pos?: KehePo[] } = {},
): DcSupplyReport {
  const stamps = [...new Set(history.map((row) => row.keheTimestamp))].sort();
  const dateOf = new Map(history.map((row) => [row.keheTimestamp, row.reportDate]));
  const reportDates = stamps.map((stamp) => dateOf.get(stamp)!);
  const latestStamp = stamps.at(-1) ?? null;
  const historyStart = reportDates[0] ?? null;
  const empty: DcSupplyReport = {
    reportDates,
    historyStart,
    latestDate: reportDates.at(-1) ?? null,
    latestStamp,
    sourceFile: options.sourceFile ?? null,
    missingDays: options.missingDays ?? [],
    rows: [],
    dcTotals: [],
    intervals: { valid: 0, estimated: 0, skippedNegative: 0, skippedUnexplained: 0 },
    po: null,
  };
  if (!latestStamp || !historyStart) return empty;
  const poMatches = options.matches ?? null;
  const matches: DcSkuPoMatch[] = [];
  const dcNames = new Map<string, string>();
  const skuNames = new Map<string, string>();

  const series = new Map<string, Map<string, HistoryRow>>();
  for (const row of history) {
    if (row.rowKind !== "sku") continue;
    const key = `${row.dcCode}|${row.upc}`;
    const byStamp = series.get(key) ?? new Map<string, HistoryRow>();
    byStamp.set(row.keheTimestamp, row);
    series.set(key, byStamp);
  }

  for (const [key, byStamp] of series) {
    const latest = byStamp.get(latestStamp);
    if (!latest) continue;
    dcNames.set(latest.dcCode, stockDcLabel(latest.dcCode, latest.dcName));
    skuNames.set(latest.upc, shortStockSkuName(latest.description ?? latest.upc));
    const match = poMatches?.get(key);
    if (match) matches.push(match);
  }
  const dcLabelOf = (code: string) => dcNames.get(code) ?? stockDcLabel(code, keheDcName(code));
  const po = poMatches ? buildKehePoReport(matches, dcLabelOf, (upc) => skuNames.get(upc) ?? upc) : null;
  const open = po
    ? openKehePos({
        // Every matched DC × SKU, including ones the newest report no longer lists.
        matches: [...poMatches!.values()],
        outside: recentOutside(options.pos ?? [], poMatches!, reportDates.at(-1)!),
        pos: options.pos ?? [],
        leads: po.leads,
        dcLabel: dcLabelOf,
        skuLabel: (upc) => skuNames.get(upc) ?? null,
      })
    : null;
  if (po && open) po.openPos = open.openPos;

  const rows: DcSkuRow[] = [];
  const totals = { valid: 0, estimated: 0, skippedNegative: 0, skippedUnexplained: 0 };
  for (const [key, byStamp] of series) {
    const latest = byStamp.get(latestStamp);
    if (!latest) continue;
    const aligned = stamps.map((stamp) => byStamp.get(stamp) ?? null);
    const present = aligned.filter((point): point is HistoryRow => point != null);
    const intervals = movementIntervals(present, receiptsOf(poMatches?.get(key)));
    const movement = weeklyMovement(intervals, latestStamp);
    totals.valid += movement.validIntervals;
    totals.estimated += movement.estimatedIntervals;
    totals.skippedNegative += movement.skippedNegative;
    totals.skippedUnexplained += movement.skippedUnexplained;

    const onHand = latest.qtyOnHand ?? 0;
    const onPo = latest.qtyOnPo ?? 0;
    const dataError = isKeheDataError(latest);
    const keheWeeksOnHand = dataError ? null : (latest.weeksOnHand ?? 0);
    const keheWeeksOnPo = dataError ? null : (latest.weeksOnPo ?? 0);
    const arkOnHand = arkWeeks(onHand, movement.weekly);
    const streak = noMovementStreak(aligned, historyStart);
    const flags: DcFlag[] = [];
    if (isNoMovement(latest)) {
      flags.push("no-movement");
      if (streak && streak.days >= NO_MOVEMENT_LONG_DAYS) flags.push("no-movement-30");
      if (streak && streak.days >= DISCONTINUATION_RISK_DAYS) flags.push("discontinuation");
    }
    if (dataError) flags.push("data-error");
    if (keheMayBeOff({ arkWeeksOnHand: arkOnHand, keheWeeksOnHand, onHand, confidence: movement.confidence })) {
      flags.push("kehe-off");
    }
    const description = latest.description ?? latest.upc;
    rows.push({
      dcCode: latest.dcCode,
      dcLabel: stockDcLabel(latest.dcCode, latest.dcName),
      upc: latest.upc,
      sku: shortStockSkuName(description),
      description,
      onHand,
      onPo,
      onSalesOrder: latest.qtyOnSalesOrder ?? 0,
      weekly: movement.weekly,
      arkWeeksOnHand: arkOnHand,
      arkWeeksOnPo: arkWeeks(onPo, movement.weekly),
      keheWeeksOnHand,
      keheWeeksOnPo,
      difference: typeof arkOnHand === "number" && keheWeeksOnHand != null ? arkOnHand - keheWeeksOnHand : null,
      confidence: movement.confidence,
      validIntervals: movement.validIntervals,
      estimatedIntervals: movement.estimatedIntervals,
      skippedIntervals: movement.skippedNegative + movement.skippedUnexplained,
      streak,
      streakText: streak ? streakLabel(streak) : null,
      flags,
      level: onHandLevel(arkOnHand),
      openPos: open?.byRow.get(key) ?? [],
      nextDelivery: open?.byRow.get(key)?.[0] ?? null,
      runsOutBeforeDelivery: null,
    });
  }

  const dcTotals = history
    .filter((row) => row.rowKind === "subtotal" && row.keheTimestamp === latestStamp)
    .map((row) => ({
      dcCode: row.dcCode,
      dcLabel: stockDcLabel(row.dcCode, row.dcName),
      keheWeeksOnHand: row.weeksOnHand,
      keheWeeksOnPo: row.weeksOnPo,
    }));

  return {
    ...empty,
    rows: rows.sort(compareRows),
    dcTotals,
    intervals: totals,
    po,
  };
}

/**
 * What depends on today, set after the cache: days each open PO has been open and Late past 6 weeks, and whether a
 * row's ARK weeks on hand end before its earliest expected PO arrival ("Runs out before PO arrives").
 */
export function withToday<T extends DcSupplyReport>(report: T, today: string): T {
  const rows = report.rows.map((row) => {
    const runs = runsOutBefore(row, today);
    return { ...row, runsOutBeforeDelivery: runs, flags: runs ? [...row.flags, "runs-out" as const] : row.flags };
  });
  const po = report.po
    ? {
        ...report.po,
        openPos: report.po.openPos.map((open) => {
          const daysOpen = Math.max(0, daysBetween(open.poDate, today));
          return { ...open, daysOpen, late: daysOpen > KEHE_PO_LEAD_DAYS.max };
        }),
      }
    : null;
  return { ...report, rows, po };
}

/**
 * PO lines for a DC × SKU the stock reports never list, so no On PO says whether they arrived: only ones that may still
 * be on the way (not yet shipped, or dated within 6 weeks of the newest report), never one HubSpot marks Delivered.
 */
function recentOutside(pos: KehePo[], matched: ReadonlyMap<string, DcSkuPoMatch>, latestDate: string) {
  const since = new Date(`${latestDate}T00:00:00Z`);
  since.setUTCDate(since.getUTCDate() - KEHE_PO_LEAD_DAYS.max);
  const cutoff = since.toISOString().slice(0, 10);
  const recent = pos.filter((po) => po.stage !== KEHE_PO_DELIVERED_STAGE && (po.shippedOn == null || po.poDate >= cutoff));
  return poSegments(recent).filter((segment) => !matched.has(`${segment.dcCode}|${segment.upc}`));
}

function runsOutBefore(row: DcSkuRow, today: string) {
  if (!row.nextDelivery || row.arkWeeksOnHand == null) return null;
  // Already out, and the PO has not arrived.
  if (row.onHand <= 0) return true;
  if (row.arkWeeksOnHand === "no-movement") return false;
  const weeksUntil = Math.max(0, daysBetween(today, row.nextDelivery.from)) / 7;
  return row.arkWeeksOnHand < weeksUntil;
}

/** Lowest ARK weeks on hand first; rows with no movement or no estimate after, by DC and SKU. */
export function compareRows(a: DcSkuRow, b: DcSkuRow) {
  const left = typeof a.arkWeeksOnHand === "number" ? a.arkWeeksOnHand : Number.POSITIVE_INFINITY;
  const right = typeof b.arkWeeksOnHand === "number" ? b.arkWeeksOnHand : Number.POSITIVE_INFINITY;
  return left - right || a.dcLabel.localeCompare(b.dcLabel) || a.sku.localeCompare(b.sku);
}

/** One bar of the chart: ARK weeks on hand and on PO for the DC over the chosen SKUs, and KEHE's own total weeks. */
export type DcBar = {
  dcCode: string;
  dcLabel: string;
  onHand: number;
  onPo: number;
  weekly: number;
  arkWeeksOnHand: number | "no-movement" | null;
  arkWeeksOnPo: number | "no-movement" | null;
  keheTotalWeeks: number | null;
  level: SupplyLevel;
  /** Open HubSpot KEHE PO lines behind the bar, earliest expected first. */
  openPos?: (RowOpenPo & { sku: string })[];
};

/**
 * Bars per DC for all SKUs (upc null) or one SKU. ARK weeks = units ÷ summed weekly movement of the rows with an
 * estimate. KEHE's marker is its DC subtotal for all SKUs, or the row's own weeks for one SKU (none on a data error).
 */
export function dcBars(report: Pick<DcSupplyReport, "rows" | "dcTotals">, upc: string | null): DcBar[] {
  const byDc = new Map<string, DcSkuRow[]>();
  for (const row of report.rows) {
    if (upc && row.upc !== upc) continue;
    const list = byDc.get(row.dcCode) ?? [];
    list.push(row);
    byDc.set(row.dcCode, list);
  }
  const totals = new Map(report.dcTotals.map((total) => [total.dcCode, total]));
  return [...byDc.entries()]
    .map(([dcCode, rows]) => {
      const onHand = rows.reduce((sum, row) => sum + row.onHand, 0);
      const onPo = rows.reduce((sum, row) => sum + row.onPo, 0);
      // Weeks come only from SKUs that move: stock with no estimate or No movement would otherwise pad the bar and
      // hide a SKU that is running out. With nothing moving the bar says No movement (or 0 when nothing is on hand).
      const moving = rows.filter((row) => (row.weekly ?? 0) > 0);
      const weekly = moving.reduce((sum, row) => sum + (row.weekly ?? 0), 0);
      const movingOnHand = moving.reduce((sum, row) => sum + row.onHand, 0);
      const movingOnPo = moving.reduce((sum, row) => sum + row.onPo, 0);
      const anyEstimate = rows.some((row) => row.weekly != null);
      const arkOnHand = moving.length ? arkWeeks(movingOnHand, weekly) : anyEstimate ? arkWeeks(onHand, 0) : null;
      const arkOnPo = moving.length ? arkWeeks(movingOnPo, weekly) : anyEstimate ? arkWeeks(onPo, 0) : null;
      let keheTotalWeeks: number | null = null;
      if (upc) {
        const row = rows[0]!;
        keheTotalWeeks = row.keheWeeksOnHand == null ? null : row.keheWeeksOnHand + (row.keheWeeksOnPo ?? 0);
      } else {
        const total = totals.get(dcCode);
        keheTotalWeeks =
          total && total.keheWeeksOnHand != null ? total.keheWeeksOnHand + (total.keheWeeksOnPo ?? 0) : null;
      }
      return {
        dcCode,
        dcLabel: rows[0]!.dcLabel,
        onHand,
        onPo,
        weekly,
        arkWeeksOnHand: arkOnHand,
        arkWeeksOnPo: arkOnPo,
        keheTotalWeeks,
        level: onHandLevel(arkOnHand),
        openPos: rows
          .flatMap((row) => row.openPos.map((open) => ({ ...open, sku: row.sku })))
          .sort((a, b) => a.from.localeCompare(b.from) || a.poName.localeCompare(b.poName)),
      };
    })
    .sort((a, b) => a.dcLabel.localeCompare(b.dcLabel));
}
