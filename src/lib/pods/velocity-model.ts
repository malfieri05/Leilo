import { POD_KINDS, type PodKind } from "@/lib/pods/events";

/**
 * Velocity: how much each point of distribution sells in a week.
 *
 *   velocity = revenue (or units) in the period ÷ average active PODs in the period ÷ weeks in the period
 *
 * The average counts the active PODs on every day of the period (a POD is active for 180 days after its last paid
 * order), so average × days is `podDays` here and the formula becomes revenue ÷ (podDays ÷ 7).
 */
export type VelocityCell = {
  revenue: number;
  units: number;
  /** Revenue on lines whose product has no unit count in the crosswalk. Units can't be shown when this is above 0. */
  noUnits: number;
  /** Active PODs added up over every day. */
  podDays: number;
};

export type VelocityMonth = { key: string; label: string; from: string; to: string; days: number };

export type VelocityData = {
  from: string;
  to: string;
  days: number;
  /** One row per group, kind and flavor ("" for extract and flakes). Groups are "all" and each channel, or a distributor key. */
  rows: ({ group: string; kind: PodKind; item: string } & VelocityCell)[];
  /** The last 12 calendar months up to the end of the period, for the group "all". */
  months: VelocityMonth[];
  trend: ({ month: string; kind: PodKind } & VelocityCell)[];
  /** Can sales in the period with no flavor reported, by group. They have no POD, so velocity leaves them out. */
  unflavored: { group: string; revenue: number }[];
};

export type VelocityMeasure = "dollars" | "units";

export const EMPTY_CELL: VelocityCell = { revenue: 0, units: 0, noUnits: 0, podDays: 0 };

export function addCells(cells: readonly VelocityCell[]): VelocityCell {
  return cells.reduce(
    (sum, cell) => ({
      revenue: sum.revenue + cell.revenue,
      units: sum.units + cell.units,
      noUnits: sum.noUnits + cell.noUnits,
      podDays: sum.podDays + cell.podDays,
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
      .filter((row) => row.group === "all" && row.kind === kind && row.podDays > 0)
      .sort((a, b) => (velocityOf(b, "dollars") ?? 0) - (velocityOf(a, "dollars") ?? 0) || a.item.localeCompare(b.item)),
  })).filter((group) => group.rows.length > 0);
}
