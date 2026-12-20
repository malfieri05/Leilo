import type { Sql } from "@/lib/db";
import { enumerateBuckets } from "@/lib/sources/sales-overview-trends";
import { invoiceChannelWhere, type InvoiceChannel } from "@/lib/sources/invoice-channel";
import { salesToDcIdentity } from "@/lib/sources/sales-to-dc";
import { dateWindow as between } from "@/lib/sources/distributor-through-queries";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";
import {
  appendPriorOpenClip,
  bucketStamp,
  bucketValueMap,
  priorYearFetchFrom,
  trendGrain,
  trendPointsFromMap,
  type TrendGrain,
  type TrendPoint,
  type TrendSeries,
} from "@/lib/sources/trend-buckets";

/** Monthly sales-to revenue for one national distributor, stacked by ship-to DC. */
export async function salesToDcTrends(
  sql: Sql,
  organizationId: string,
  channel: Extract<InvoiceChannel, "KEHE" | "UNFI">,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
): Promise<TrendSeries[]> {
  const params: unknown[] = [organizationId];
  const where = invoiceChannelWhere(channel, region, params);
  const grain = trendGrain(period);
  const fetchFrom = period.from ? priorYearFetchFrom(period.from, grain) : period.from;
  const current = between("o.ship_date", fetchFrom, period.to, params);
  const clip = appendPriorOpenClip(params, "o.ship_date", grain, period.to ?? today);
  const rows = asRows(
    await sql.query(
      `SELECT date_trunc('${grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(NULLIF(btrim(o.ship_city), ''), '') AS city,
              COALESCE(SUM(o.revenue), 0) AS revenue,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${clip}), 0) AS revenue_yoy
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND ${where}
         AND ${current}
       GROUP BY 1, 2
       ORDER BY 1, 2`,
      params,
    ),
  );
  const through = period.to ?? today;
  const byDc = new Map<string, { label: string; rows: Record<string, unknown>[] }>();
  for (const row of rows) {
    const identity = salesToDcIdentity(channel, text(row.city));
    const bucket = byDc.get(identity.id) ?? { label: identity.label, rows: [] };
    bucket.rows.push(row);
    byDc.set(identity.id, bucket);
  }
  const spine =
    period.from && period.to
      ? enumerateBuckets(period.from, period.to, grain)
      : [...new Set(rows.map((row) => bucketStamp(row.bucket)).filter((bucket): bucket is string => Boolean(bucket)))].sort();
  return [...byDc.entries()]
    .map(([id, item]) => ({
      id,
      label: item.label,
      points: trendPoints(item.rows, grain, period, through),
      periodRevenue: item.rows.reduce((sum, row) => {
        const bucket = bucketStamp(row.bucket);
        return bucket && spine.includes(bucket) ? sum + num(row.revenue) : sum;
      }, 0),
    }))
    .filter((item) => item.periodRevenue > 0)
    .sort((a, b) => b.periodRevenue - a.periodRevenue || a.label.localeCompare(b.label))
    .map(({ id, label, points }) => ({ id, label, points }));
}

function trendPoints(
  rows: Record<string, unknown>[],
  grain: TrendGrain,
  period: ResolvedPeriod,
  through: string,
): TrendPoint[] {
  const byBucket = bucketValueMap(rows, "revenue");
  const priorByBucket = bucketValueMap(rows, "revenue_yoy");
  if (period.from && period.to) {
    return trendPointsFromMap(enumerateBuckets(period.from, period.to, grain), byBucket, grain, priorByBucket, through);
  }
  return trendPointsFromMap([...byBucket.keys()].sort(), byBucket, grain, priorByBucket, through);
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function text(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}
