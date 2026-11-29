import type { ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export type TrendPoint = { label: string; value: number };

export type TrendSeries = { id: string; label: string; points: TrendPoint[] };

export type SalesTrends = {
  channels: TrendSeries[];
  accounts: TrendPoint[];
  skus: TrendSeries[];
  families: TrendSeries[];
  atRisk: TrendPoint[];
};

export function trendGrain(period: ResolvedPeriod): "week" | "month" {
  if (period.from && period.to && period.from.slice(0, 7) === period.to.slice(0, 7)) return "week";
  return "month";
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