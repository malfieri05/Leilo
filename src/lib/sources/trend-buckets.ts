import { addDays, shiftYears, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export type TrendPoint = { label: string; value: number; priorYearValue?: number };

export type TrendSeries = { id: string; label: string; points: TrendPoint[] };

export type SalesTrends = {
  channels: TrendSeries[];
  accounts: TrendPoint[];
  skus: TrendSeries[];
  families: TrendSeries[];
};

export function trendGrain(period: ResolvedPeriod): "week" | "month" {
  if (period.from && period.to && period.from.slice(0, 7) === period.to.slice(0, 7)) return "week";
  return "month";
}

/** Same month last year, or 52 weeks earlier for weekly grain. */
export function priorYearBucket(iso: string, grain: "week" | "month") {
  return grain === "month" ? shiftYears(iso, -1) : addDays(iso, -364);
}

export function priorYearFetchFrom(from: string, grain: "week" | "month") {
  return priorYearBucket(from, grain);
}

export function bucketValueMap(rows: Record<string, unknown>[], valueKey: string) {
  const byBucket = new Map<string, number>();
  for (const row of rows) {
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    byBucket.set(bucket, (byBucket.get(bucket) ?? 0) + num(row[valueKey]));
  }
  return byBucket;
}

export function trendPointsFromMap(
  spine: string[],
  byBucket: Map<string, number>,
  grain: "week" | "month",
): TrendPoint[] {
  return spine.map((bucket) => ({
    label: formatTrendBucket(bucket, grain),
    value: byBucket.get(bucket) ?? 0,
    priorYearValue: byBucket.get(priorYearBucket(bucket, grain)) ?? 0,
  }));
}

/** One series from several that share a bucket spine. */
export function sumTrendSeries(series: TrendSeries[]): TrendPoint[] {
  const first = series[0];
  if (!first) return [];
  return first.points.map((point, index) => ({
    label: point.label,
    value: series.reduce((sum, item) => sum + (item.points[index]?.value ?? 0), 0),
    priorYearValue: series.reduce((sum, item) => sum + (item.points[index]?.priorYearValue ?? 0), 0),
  }));
}

export function formatTrendBucket(iso: string | null, grain: "week" | "month") {
  if (!iso) return "—";
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  if (grain === "month") {
    return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  }
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function bucketStamp(value: unknown) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && value) return value.slice(0, 10);
  return null;
}

export function mapTrendRows(
  rows: Record<string, unknown>[],
  grain: "week" | "month",
  valueKey: string,
): TrendPoint[] {
  return rows.map((row) => ({
    label: formatTrendBucket(bucketStamp(row.bucket), grain),
    value: num(row[valueKey]),
  }));
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}