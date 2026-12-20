import { addDays, shiftYears, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export type TrendPoint = { label: string; value: number; priorYearValue?: number; tooltipLabel?: string };

export type TrendSeries = { id: string; label: string; points: TrendPoint[] };

export type SalesTrends = {
  channels: TrendSeries[];
  /** Distinct HubSpot store companies (locations) ordering in each bucket. */
  accounts: TrendPoint[];
  /** Distinct HubSpot parent / standalone companies ordering in each bucket. */
  accountParents: TrendPoint[];
  /** Distinct locations across the selected period (not sum of buckets). */
  periodLocations: number;
  /** Distinct parent/standalone accounts across the selected period. */
  periodAccounts: number;
  skus: TrendSeries[];
  families: TrendSeries[];
  /** Month-end Location snapshot counts: lifetime, total, key, mature, new, at risk, past. */
  customerTypes: TrendSeries[];
};

export type TrendGrain = "day" | "week" | "month";

export function trendGrain(period: ResolvedPeriod): TrendGrain {
  if (period.key === "mtd" && period.from && period.to) return "day";
  if (period.from && period.to && period.from.slice(0, 7) === period.to.slice(0, 7)) return "week";
  return "month";
}

/** Same calendar day or month last year. Weeks step back 52 weeks so weekdays still line up. */
export function priorYearBucket(iso: string, grain: TrendGrain) {
  return grain === "week" ? addDays(iso, -364) : shiftYears(iso, -1);
}

export function priorYearFetchFrom(from: string, grain: TrendGrain) {
  return priorYearBucket(from, grain);
}

/** Same-day cutoff inside the prior-year bucket that pairs with the range end. */
export function clipPriorOpenBucketSql(dateExpr: string, grain: TrendGrain, priorEndSlot: string) {
  return `(date_trunc('${grain}', ${dateExpr}::timestamp)::date <> date_trunc('${grain}', ${priorEndSlot}::date)::date
    OR ${dateExpr} <= ${priorEndSlot}::date)`;
}

export function appendPriorOpenClip(
  params: unknown[],
  dateExpr: string,
  grain: TrendGrain,
  rangeTo: string,
) {
  params.push(priorYearBucket(rangeTo, grain));
  return clipPriorOpenBucketSql(dateExpr, grain, `$${params.length}`);
}

/** JS twin of {@link clipPriorOpenBucketSql}. */
export function priorOpenBucketIncludes(shipDate: string, rangeTo: string, grain: TrendGrain) {
  const priorEnd = priorYearBucket(rangeTo, grain);
  if (bucketStart(shipDate, grain) !== bucketStart(priorEnd, grain)) return true;
  return shipDate <= priorEnd;
}

function bucketStart(iso: string, grain: TrendGrain) {
  if (grain === "day") return iso;
  if (grain === "month") return `${iso.slice(0, 7)}-01`;
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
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
  grain: TrendGrain,
  priorByBucket: Map<string, number> = byBucket,
  rangeTo?: string,
): TrendPoint[] {
  const last = spine[spine.length - 1];
  return spine.map((bucket) => {
    const through = bucket === last && rangeTo ? openThroughLabel(bucket, rangeTo, grain) : null;
    return {
      label: formatTrendBucket(bucket, grain),
      ...(through ? { tooltipLabel: through } : {}),
      value: byBucket.get(bucket) ?? 0,
      priorYearValue: priorByBucket.get(priorYearBucket(bucket, grain)) ?? 0,
    };
  });
}

/** Day the open bucket runs through. Closed buckets keep the month or week label. */
function openThroughLabel(bucket: string, rangeTo: string, grain: TrendGrain) {
  if (grain === "day") return null;
  if (grain === "month") {
    if (rangeTo.slice(0, 7) !== bucket.slice(0, 7)) return null;
    const [year, month, day] = rangeTo.split("-").map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (day >= lastDay) return null;
  } else {
    const weekEnd = addDays(bucket, 6);
    if (rangeTo < bucket || rangeTo >= weekEnd) return null;
  }
  const date = new Date(`${rangeTo}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** One series from several that share a bucket spine. */
export function sumTrendSeries(series: TrendSeries[]): TrendPoint[] {
  const first = series[0];
  if (!first) return [];
  return first.points.map((point, index) => ({
    label: point.label,
    ...(point.tooltipLabel ? { tooltipLabel: point.tooltipLabel } : {}),
    value: series.reduce((sum, item) => sum + (item.points[index]?.value ?? 0), 0),
    priorYearValue: series.reduce((sum, item) => sum + (item.points[index]?.priorYearValue ?? 0), 0),
  }));
}

export function formatTrendBucket(iso: string | null, grain: TrendGrain) {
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
  grain: TrendGrain,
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