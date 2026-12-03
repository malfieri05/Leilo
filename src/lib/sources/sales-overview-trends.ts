import type { Sql } from "@/lib/db";
import { retailerRevenueOrderSql } from "@/lib/sources/account-status";
import { hubspotOverviewChannelSql } from "@/lib/sources/hubspot-sales-segment";
import {
  productFamilies,
  productFamily,
  regionStates,
  type ProductFamily,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";
import {
  bucketStamp,
  priorYearFetchFrom,
  trendGrain,
  trendPointsFromMap,
  type SalesTrends,
  type TrendSeries,
} from "@/lib/sources/trend-buckets";
import { shiftMonths } from "@/lib/sources/cohort-retention";

export type { SalesTrends, TrendSeries };

const CHANNELS = ["Direct", "DSD", "KEHE", "UNFI"] as const;

/** Bucket starts from `from` through `to`, matching Postgres date_trunc week (Monday) or month. */
export function enumerateBuckets(from: string, to: string, grain: "week" | "month") {
  const buckets: string[] = [];
  let cursor = grain === "month" ? `${from.slice(0, 7)}-01` : mondayOf(from);
  const end = grain === "month" ? `${to.slice(0, 7)}-01` : mondayOf(to);
  let guard = 0;
  while (cursor <= end && guard < 400) {
    buckets.push(cursor);
    cursor = grain === "month" ? shiftMonths(cursor, 1) : addDays(cursor, 7);
    guard += 1;
  }
  return buckets;
}

export async function loadSalesTrends(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesTrends> {
  const range = trendRange(period, today);
  const fetchRange: Range = { ...range, from: priorYearFetchFrom(range.from, range.grain) };
  const [channels, accounts, skuRows, atRisk, skuNames] = await Promise.all([
    channelRevenue(sql, organizationId, query, fetchRange),
    accountCounts(sql, organizationId, query, fetchRange),
    skuBuckets(sql, organizationId, query, fetchRange),
    atRiskCounts(sql, organizationId, query, fetchRange),
    loadSkuDisplayMap(sql, organizationId),
  ]);
  const spine = enumerateBuckets(range.from, range.to, range.grain);
  return {
    channels: seriesFromRows(CHANNELS.map((id) => ({ id, label: id })), channels, "channel", "revenue", spine, range.grain),
    accounts: pointsFromRows(accounts, "accounts", spine, range.grain),
    skus: topSkuSeries(skuRows, skuNames, spine, range.grain),
    families: familySeries(skuRows, spine, range.grain),
    atRisk: pointsFromRows(atRisk, "at_risk", spine, range.grain),
  };
}

type Range = { from: string; to: string; grain: "week" | "month" };

function trendRange(period: ResolvedPeriod, today: string): Range {
  if (period.from && period.to) {
    return { from: period.from, to: period.to, grain: trendGrain(period) };
  }
  const to = today;
  const from = shiftMonths(today, -35);
  return { from, to, grain: "month" };
}

async function channelRevenue(sql: Sql, organizationId: string, query: SalesQuery, range: Range) {
  const params: unknown[] = [organizationId, range.from, range.to];
  const region = revenueRegion(query.region, params);
  const method = hubspotOverviewChannelSql(query.channel);
  return asRows(
    await sql.query(
      `SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              CASE
                WHEN o.ordering_method = 'Direct' AND o.direction = 'direct' AND o.exclude_from_direct = false THEN 'Direct'
                WHEN o.ordering_method = 'DSD' AND o.direction = 'to' THEN 'DSD'
                WHEN o.ordering_method = 'KEHE' AND o.direction = 'to' THEN 'KEHE'
                WHEN o.ordering_method = 'UNFI' AND o.direction = 'to' THEN 'UNFI'
              END AS channel,
              COALESCE(SUM(o.revenue), 0) AS revenue
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date >= $2::date
         AND o.ship_date <= $3::date
         AND ${method}
         ${region}
       GROUP BY 1, 2
       ORDER BY 1`,
      params,
    ),
  );
}

async function accountCounts(sql: Sql, organizationId: string, query: SalesQuery, range: Range) {
  const params: unknown[] = [organizationId, range.from, range.to];
  const region = revenueRegion(query.region, params);
  const method = hubspotOverviewChannelSql(query.channel);
  return asRows(
    await sql.query(
      `SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              COUNT(DISTINCT o.account_id)::int AS accounts
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND o.ship_date >= $2::date
         AND o.ship_date <= $3::date
         AND ${method}
         ${region}
       GROUP BY 1
       ORDER BY 1`,
      params,
    ),
  );
}

async function skuBuckets(sql: Sql, organizationId: string, query: SalesQuery, range: Range) {
  const params: unknown[] = [organizationId, range.from, range.to];
  const region = revenueRegion(query.region, params);
  const method = hubspotOverviewChannelSql(query.channel);
  return asRows(
    await sql.query(
      `SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(NULLIF(btrim(l.sku), ''), '') AS sku,
              COALESCE(l.product_type, '') AS title,
              SUM(l.revenue) AS revenue
       FROM order_lines l
       JOIN orders o ON o.id = l.order_id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date >= $2::date
         AND o.ship_date <= $3::date
         AND l.revenue > 0
         AND ${method}
         ${region}
       GROUP BY 1, 2, 3`,
      params,
    ),
  );
}

async function atRiskCounts(sql: Sql, organizationId: string, query: SalesQuery, range: Range) {
  const params: unknown[] = [organizationId, range.from, range.to];
  const region = accountRegion(query.region, params);
  const paid = retailerRevenueOrderSql();
  return asRows(
    await sql.query(
      `WITH spine AS (
         SELECT gs::date AS bucket_start,
                CASE
                  WHEN '${range.grain}' = 'week' THEN (gs::date + 6)
                  ELSE (gs::date + interval '1 month' - interval '1 day')::date
                END AS bucket_end
         FROM generate_series(
           date_trunc('${range.grain}', $2::timestamp),
           date_trunc('${range.grain}', $3::timestamp),
           interval '1 ${range.grain}'
         ) gs
       ),
       ships AS (
         SELECT o.account_id, o.ship_date::date AS ship_date
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND a.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND o.ship_date <= $3::date
           AND ${paid}
           ${region}
           ${excludeDistributorAccountSql("a.name")}
       ),
       last_by_bucket AS (
         SELECT s.bucket_start, s.bucket_end, ships.account_id, MAX(ships.ship_date) AS last_ship
         FROM spine s
         JOIN ships ON ships.ship_date <= s.bucket_end
         GROUP BY s.bucket_start, s.bucket_end, ships.account_id
       )
       SELECT s.bucket_start AS bucket,
              COUNT(last.account_id)::int AS at_risk
       FROM spine s
       LEFT JOIN last_by_bucket last
         ON last.bucket_start = s.bucket_start
        AND last.last_ship < (s.bucket_end - interval '90 days')::date
        AND last.last_ship >= (s.bucket_end - interval '150 days')::date
       GROUP BY s.bucket_start
       ORDER BY 1`,
      params,
    ),
  );
}

function topSkuSeries(
  rows: Record<string, unknown>[],
  skuNames: Awaited<ReturnType<typeof loadSkuDisplayMap>>,
  spine: string[],
  grain: "week" | "month",
): TrendSeries[] {
  const totals = new Map<string, { label: string; revenue: number }>();
  const bySku = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const raw = text(row.sku);
    const title = text(row.title);
    const label = resolveSkuDisplayName(raw, title, skuNames) || raw || title || "No SKU";
    const key = label;
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    const revenue = num(row.revenue);
    const current = totals.get(key) ?? { label, revenue: 0 };
    current.revenue += revenue;
    totals.set(key, current);
    const series = bySku.get(key) ?? new Map<string, number>();
    series.set(bucket, (series.get(bucket) ?? 0) + revenue);
    bySku.set(key, series);
  }
  const display = new Set(spine);
  const ranked = [...totals.entries()]
    .map(([label, item]) => {
      let revenue = 0;
      const buckets = bySku.get(label);
      if (buckets) {
        for (const [bucket, amount] of buckets) {
          if (display.has(bucket)) revenue += amount;
        }
      }
      return { ...item, revenue };
    })
    .sort((a, b) => b.revenue - a.revenue || a.label.localeCompare(b.label));
  const top = ranked.slice(0, 5);
  const rest = new Set(ranked.slice(5).map((item) => item.label));
  const series = top.map((item) => ({
    id: item.label,
    label: item.label,
    points: trendPointsFromMap(spine, bySku.get(item.label) ?? new Map(), grain),
  }));
  if (rest.size > 0) {
    const otherMap = new Map<string, number>();
    for (const label of rest) {
      const source = bySku.get(label);
      if (!source) continue;
      for (const [bucket, value] of source) {
        otherMap.set(bucket, (otherMap.get(bucket) ?? 0) + value);
      }
    }
    series.push({
      id: "other",
      label: "Other",
      points: trendPointsFromMap(spine, otherMap, grain),
    });
  }
  return series.filter((item) => item.points.some((point) => point.value > 0));
}

function familySeries(rows: Record<string, unknown>[], spine: string[], grain: "week" | "month"): TrendSeries[] {
  const byFamily = new Map<ProductFamily, Map<string, number>>(productFamilies.map((family) => [family, new Map()]));
  for (const row of rows) {
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    const family = productFamily(text(row.sku) || null, text(row.title) || null);
    const series = byFamily.get(family) ?? new Map<string, number>();
    series.set(bucket, (series.get(bucket) ?? 0) + num(row.revenue));
    byFamily.set(family, series);
  }
  return productFamilies
    .map((family) => ({
      id: family,
      label: family,
      points: trendPointsFromMap(spine, byFamily.get(family) ?? new Map(), grain),
    }))
    .filter((item) => item.points.some((point) => point.value > 0));
}

function seriesFromRows(
  catalog: { id: string; label: string }[],
  rows: Record<string, unknown>[],
  idKey: string,
  valueKey: string,
  spine: string[],
  grain: "week" | "month",
): TrendSeries[] {
  const byId = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const id = text(row[idKey]);
    const bucket = bucketStamp(row.bucket);
    if (!id || !bucket) continue;
    const series = byId.get(id) ?? new Map<string, number>();
    series.set(bucket, (series.get(bucket) ?? 0) + num(row[valueKey]));
    byId.set(id, series);
  }
  return catalog
    .filter((item) => {
      const series = byId.get(item.id);
      if (!series) return false;
      return spine.some((bucket) => (series.get(bucket) ?? 0) > 0);
    })
    .map((item) => ({
      id: item.id,
      label: item.label,
      points: trendPointsFromMap(spine, byId.get(item.id) ?? new Map(), grain),
    }));
}

function pointsFromRows(rows: Record<string, unknown>[], valueKey: string, spine: string[], grain: "week" | "month") {
  const byBucket = new Map<string, number>();
  for (const row of rows) {
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    byBucket.set(bucket, num(row[valueKey]));
  }
  return trendPointsFromMap(spine, byBucket, grain);
}

function revenueRegion(region: SalesQuery["region"], params: unknown[]) {
  const states = stateSlots(region, params);
  if (!states) return "";
  return `AND o.ordering_method = 'Direct'
    AND o.direction = 'direct'
    AND o.exclude_from_direct = false
    AND upper(btrim(a.region)) IN (${states})
    AND a.name !~* '\\m(kehe|unfi)\\M'`;
}

function accountRegion(region: SalesQuery["region"], params: unknown[]) {
  const states = stateSlots(region, params);
  if (!states) return "";
  return `AND upper(btrim(a.region)) IN (${states})`;
}

function stateSlots(region: SalesQuery["region"], params: unknown[]) {
  const states = regionStates(region);
  if (!states) return "";
  return states
    .map((state) => {
      params.push(state);
      return `$${params.length}`;
    })
    .join(", ");
}

function mondayOf(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}
