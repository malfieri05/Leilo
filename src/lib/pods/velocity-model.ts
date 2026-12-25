import { POD_KINDS, type PodKind } from "@/lib/pods/events";
import { TOO_EARLY_DAYS, runRateWindow } from "@/lib/run-rate";

/**
 * Velocity: how much each point of distribution (POD) sells in a week.
 *
 * Each POD (one location carrying one flavor, or buying Kava extract or flakes) has its own clock, starting at that
 * location's first paid order of it. A POD 12+ months old counts its sales in the last 12 full calendar months over
 * that window's weeks; a newer one counts its sales since the first order over the weeks since then (at least 1, at
 * most the window). The same rules as the location run rate (src/lib/run-rate.ts). A POD under 60 days is counted in
 * `tooEarly` and left out, and so is one with no sales in its span.
 *
 *   velocity = the counted PODs' sales ÷ their POD-weeks   (podDays ÷ 7)
 *
 * A flavor's, a product type's and a channel's velocity add up the cells of their PODs. The monthly trend keeps the
 * month-by-month formula: that month's sales ÷ its active POD-days (active for 180 days after the last order).
 */
export type VelocityCell = {
  revenue: number;
  units: number;
  /** Revenue on lines whose product has no unit count in the crosswalk. Units can't be shown when this is above 0. */
  noUnits: number;
  /** The counted PODs' days (each POD's weeks × 7). On the trend: active PODs added up over every day of the month. */
  podDays: number;
  /** PODs in the velocity. 0 on the trend. */
  pods: number;
  /** PODs under 60 days old: shown, never in the velocity. 0 on the trend. */
  tooEarly: number;
};

/**
 * A POD's span, the same rule as the velocity SQL in velocity.ts: 12+ months old uses the window's days; newer uses
 * the days since its first order, at least 7 and at most the window. Under 60 days it is too early.
 */
function addDays(day: string, days: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function podClock(first: string, asOf: string) {
  const window = runRateWindow(asOf);
  const windowDays = daysIn(window.from, window.to);
  const since = daysIn(first, asOf) - 1;
  const established = first <= window.from;
  const days = established ? windowDays : Math.min(Math.max(7, since), windowDays);
  return {
    established,
    days,
    /** First day whose sales count: the window's start, the first order, or, when the weeks are capped, the window's length before `asOf`. */
    countFrom: established ? window.from : since >= windowDays ? addDays(asOf, -(windowDays - 1)) : first,
    tooEarly: since < TOO_EARLY_DAYS,
  };
}

export type VelocityMonth = { key: string; label: string; from: string; to: string; days: number };

export type VelocityData = {
  from: string;
  to: string;
  days: number;
  /** The 12 full calendar months before the month of `to`: the window of a POD 12+ months old. */
  window: { from: string; to: string };
  /** One row per group, kind and flavor ("" for extract and flakes). Groups are "all" and each channel, or a distributor key. */
  rows: ({ group: string; kind: PodKind; item: string } & VelocityCell)[];
  /** The last 12 calendar months up to the end of the period, for the group "all". */
  months: VelocityMonth[];
  trend: ({ month: string; kind: PodKind } & VelocityCell)[];
  /** Can sales in the period with no flavor reported, by group. They have no POD, so velocity leaves them out. */
  unflavored: { group: string; revenue: number }[];
};

export type VelocityMeasure = "dollars" | "units";

export const EMPTY_CELL: VelocityCell = { revenue: 0, units: 0, noUnits: 0, podDays: 0, pods: 0, tooEarly: 0 };

export function addCells(cells: readonly VelocityCell[]): VelocityCell {
  return cells.reduce(
    (sum, cell) => ({
      revenue: sum.revenue + cell.revenue,
      units: sum.units + cell.units,
      noUnits: sum.noUnits + cell.noUnits,
      podDays: sum.podDays + cell.podDays,
      pods: sum.pods + cell.pods,
      tooEarly: sum.tooEarly + cell.tooEarly,
    }),
    EMPTY_CELL,
  );
}

/** Null when nothing was active, or for units when part of the sales has no unit count. */
export function velocityOf(cell: VelocityCell, measure: VelocityMeasure): number | null {
  if (cell.podDays <= 0) return null;
  if (measure === "units" && cell.noUnits > 0) return null;
  return (measure === "dollars" ? cell.revenue : cell.units) / (cell.podDays / 7);
}

export function averagePods(cell: VelocityCell, days: number) {
  return days > 0 ? cell.podDays / days : 0;
}

export function kindCell(rows: VelocityData["rows"], group: string, kind: PodKind) {
  return addCells(rows.filter((row) => row.group === group && row.kind === kind));
}

/** Calendar months ending with the one `to` is in, the last one cut at `to`. */
export function velocityMonths(to: string, count = 12): VelocityMonth[] {
  const [year, month] = to.split("-").map(Number);
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(Date.UTC(year, month - 1 - (count - 1 - index), 1));
    const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    const from = start.toISOString().slice(0, 10);
    const last = next.toISOString().slice(0, 10);
    const end = last < to ? last : to;
    return {
      key: from.slice(0, 7),
      label: start.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }),
      from,
      to: end,
      days: daysIn(from, end),
    };
  });
}

/** Both ends counted. */
export function daysIn(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

export function velocityText(value: number | null, measure: VelocityMeasure) {
  if (value == null) return "—";
  if (measure === "dollars") return `$${value.toFixed(2)}`;
  return value.toFixed(value >= 10 ? 1 : 2);
}

/** Rows for the flavor table: kinds that sold or had PODs, highest dollar velocity first. */
export function velocityFlavors(data: VelocityData) {
  return POD_KINDS.map((kind) => ({
    kind,
    rows: data.rows
      .filter((row) => row.group === "all" && row.kind === kind && (row.podDays > 0 || row.tooEarly > 0))
      .sort((a, b) => (velocityOf(b, "dollars") ?? 0) - (velocityOf(a, "dollars") ?? 0) || a.item.localeCompare(b.item)),
  })).filter((group) => group.rows.length > 0);
}
