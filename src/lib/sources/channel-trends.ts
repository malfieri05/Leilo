import type { Sql } from "@/lib/db";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedIndustrySql } from "@/lib/sources/direct-model";
import { cityFromAccountAddress, regionStates, type RegionKey, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";
import { shiftMonths } from "@/lib/sources/cohort-retention";
import { enumerateBuckets } from "@/lib/sources/sales-overview-trends";
import {
  bucketStamp,
  priorYearFetchFrom,
  trendGrain,
  trendPointsFromMap,
  type TrendPoint,
  type TrendSeries,
} from "@/lib/sources/trend-buckets";

export type ChannelScope = {
  /** Bound values. `$1` is the organization id. */
  params: unknown[];
  /** Extra predicate on `orders o` and `accounts a`. */
  whereSql: string;
};

export type TopAccountRow = {
  name: string;
  city: string | null;
  state: string | null;
  revenue: number;
  skuCount: number;
  industryType: string | null;
};

export type HealthSnapshot = {
  lifetime: number;
  active: number;
  atRisk: number;
  past: number;
};

export type HealthTrend = {
  active: TrendPoint[];
  atRisk: TrendPoint[];
  past: TrendPoint[];
};

type Range = { from: string; to: string; grain: "week" | "month" };

export function accountRegionSql(region: RegionKey, params: unknown[]) {
  const states = regionStates(region);
  if (!states) return "";
  const slots = states.map((state) => {
    params.push(state);
    return `$${params.length}`;
  });
  return `AND upper(btrim(a.region)) IN (${slots.join(", ")})`;
}

export async function revenueTrendBuckets(sql: Sql, scope: ChannelScope, period: ResolvedPeriod, today: string) {
  const range = trendRange(period, today);
  const params = [...scope.params, queryFrom(range), range.to];
  const fromSlot = `$${params.length - 1}`;
  const toSlot = `$${params.length}`;
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(SUM(o.revenue), 0) AS revenue
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND o.ship_date >= ${fromSlot}::date
         AND o.ship_date <= ${toSlot}::date
         AND ${scope.whereSql}
       GROUP BY 1
       ORDER BY 1`,
      params,
    ),
  );
  return alignPoints(rows, "revenue", range);
}

export async function accountsTrendBuckets(sql: Sql, scope: ChannelScope, period: ResolvedPeriod, today: string) {
  const range = trendRange(period, today);
  const params = [...scope.params, queryFrom(range), range.to];
  const fromSlot = `$${params.length - 1}`;
  const toSlot = `$${params.length}`;
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              COUNT(DISTINCT o.account_id) FILTER (WHERE o.account_id IS NOT NULL)::int AS accounts
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND o.ship_date >= ${fromSlot}::date
         AND o.ship_date <= ${toSlot}::date
         AND ${scope.whereSql}
       GROUP BY 1
       ORDER BY 1`,
      params,
    ),
  );
  return alignPoints(rows, "accounts", range);
}

export async function healthSnapshot(sql: Sql, scope: ChannelScope, today: string): Promise<HealthSnapshot> {
  const params = [...scope.params, addDays(today, -90), addDays(today, -150)];
  const d90 = `$${params.length - 1}`;
  const d150 = `$${params.length}`;
  const row = first(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       rolled AS (
         SELECT MAX(o.ship_date) AS last_ship
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${scope.whereSql}
         GROUP BY a.id
       )
       SELECT
         COUNT(*)::int AS lifetime,
         COUNT(*) FILTER (WHERE last_ship >= ${d90}::date)::int AS active,
         COUNT(*) FILTER (WHERE last_ship < ${d90}::date AND last_ship >= ${d150}::date)::int AS at_risk,
         COUNT(*) FILTER (WHERE last_ship < ${d150}::date)::int AS past
       FROM rolled`,
      params,
    ),
  );
  return {
    lifetime: num(row.lifetime),
    active: num(row.active),
    atRisk: num(row.at_risk),
    past: num(row.past),
  };
}

export async function healthTrendBuckets(sql: Sql, scope: ChannelScope, period: ResolvedPeriod, today: string): Promise<HealthTrend> {
  const range = trendRange(period, today);
  const params = [...scope.params, queryFrom(range), range.to];
  const fromSlot = `$${params.length - 1}`;
  const toSlot = `$${params.length}`;
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       spine AS (
         SELECT gs::date AS bucket_start,
                CASE
                  WHEN '${range.grain}' = 'week' THEN (gs::date + 6)
                  ELSE (gs::date + interval '1 month' - interval '1 day')::date
                END AS bucket_end
         FROM generate_series(
           date_trunc('${range.grain}', ${fromSlot}::timestamp),
           date_trunc('${range.grain}', ${toSlot}::timestamp),
           interval '1 ${range.grain}'
         ) gs
       ),
       ships AS (
         SELECT o.account_id, o.ship_date::date AS ship_date
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND o.ship_date <= ${toSlot}::date
           AND ${scope.whereSql}
       ),
       last_by_bucket AS (
         SELECT s.bucket_start, ships.account_id, MAX(ships.ship_date) AS last_ship
         FROM spine s
         JOIN ships ON ships.ship_date <= s.bucket_end
         GROUP BY s.bucket_start, ships.account_id
       )
       SELECT s.bucket_start AS bucket,
              COUNT(last.account_id) FILTER (
                WHERE last.last_ship >= (s.bucket_end - interval '90 days')::date
              )::int AS active,
              COUNT(last.account_id) FILTER (
                WHERE last.last_ship < (s.bucket_end - interval '90 days')::date
                  AND last.last_ship >= (s.bucket_end - interval '150 days')::date
              )::int AS at_risk,
              COUNT(last.account_id) FILTER (
                WHERE last.last_ship < (s.bucket_end - interval '150 days')::date
              )::int AS past
       FROM spine s
       LEFT JOIN last_by_bucket last ON last.bucket_start = s.bucket_start
       GROUP BY s.bucket_start
       ORDER BY 1`,
      params,
    ),
  );
  return {
    active: alignPoints(rows, "active", range),
    atRisk: alignPoints(rows, "at_risk", range),
    past: alignPoints(rows, "past", range),
  };
}

export async function industryRevenueTrend(
  sql: Sql,
  scope: ChannelScope,
  period: ResolvedPeriod,
  today: string,
): Promise<TrendSeries[]> {
  const range = trendRange(period, today);
  const params = [...scope.params, queryFrom(range), range.to];
  const fromSlot = `$${params.length - 1}`;
  const toSlot = `$${params.length}`;
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), 'Needs a type') AS industry,
              COALESCE(SUM(o.revenue), 0) AS revenue
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND o.ship_date >= ${fromSlot}::date
         AND o.ship_date <= ${toSlot}::date
         AND ${scope.whereSql}
       GROUP BY 1, 2`,
      params,
    ),
  );
  return topSeries(rows, "industry", "revenue", range, 5);
}

export async function topAccounts(
  sql: Sql,
  scope: ChannelScope,
  period: ResolvedPeriod,
  today: string,
): Promise<TopAccountRow[]> {
  const range = trendRange(period, today);
  const params = [...scope.params, range.from, range.to];
  const fromSlot = `$${params.length - 1}`;
  const toSlot = `$${params.length}`;
  const window = `o.ship_date >= ${fromSlot}::date AND o.ship_date <= ${toSlot}::date`;
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       sku_counts AS (
         SELECT o.account_id, COUNT(DISTINCT NULLIF(btrim(l.sku), ''))::int AS sku_count
         FROM orders o
         JOIN order_lines l ON l.order_id = o.id
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND ${window}
           AND l.revenue > 0
           AND ${scope.whereSql}
         GROUP BY o.account_id
       )
       SELECT
         a.name,
         NULLIF(btrim(a.address), '') AS address,
         NULLIF(btrim(a.region), '') AS state,
         NULLIF(btrim(${resolvedIndustrySql()}), '') AS industry_type,
         COALESCE(SUM(o.revenue), 0) AS revenue,
         COALESCE(MAX(sk.sku_count), 0)::int AS sku_count
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       LEFT JOIN sku_counts sk ON sk.account_id = a.id
       WHERE o.organization_id = $1
         AND ${window}
         AND ${scope.whereSql}
       GROUP BY a.id, a.name, a.address, a.region, 4
       HAVING COALESCE(SUM(o.revenue), 0) > 0
       ORDER BY revenue DESC, a.name
       LIMIT 40`,
      params,
    ),
  );
  return rows.map((row) => ({
    name: text(row.name) || "Unnamed account",
    city: cityFromAccountAddress(text(row.address) || null),
    state: text(row.state) || null,
    revenue: num(row.revenue),
    skuCount: num(row.sku_count),
    industryType: text(row.industry_type) || null,
  }));
}

export function trendRange(period: ResolvedPeriod, today: string): Range {
  if (period.from && period.to) return { from: period.from, to: period.to, grain: trendGrain(period) };
  return { from: shiftMonths(today, -35), to: today, grain: "month" };
}

function queryFrom(range: Range) {
  return priorYearFetchFrom(range.from, range.grain);
}

function alignPoints(rows: Record<string, unknown>[], valueKey: string, range: Range): TrendPoint[] {
  const byBucket = new Map<string, number>();
  for (const row of rows) {
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    byBucket.set(bucket, num(row[valueKey]));
  }
  return trendPointsFromMap(enumerateBuckets(range.from, range.to, range.grain), byBucket, range.grain);
}

function topSeries(
  rows: Record<string, unknown>[],
  idKey: string,
  valueKey: string,
  range: Range,
  limit: number,
): TrendSeries[] {
  const spine = enumerateBuckets(range.from, range.to, range.grain);
  const display = new Set(spine);
  const totals = new Map<string, number>();
  const byId = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const id = text(row[idKey]) || "Other";
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    const value = num(row[valueKey]);
    if (display.has(bucket)) totals.set(id, (totals.get(id) ?? 0) + value);
    const series = byId.get(id) ?? new Map<string, number>();
    series.set(bucket, (series.get(bucket) ?? 0) + value);
    byId.set(id, series);
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = ranked.slice(0, limit).map(([id]) => id);
  const rest = new Set(ranked.slice(limit).map(([id]) => id));
  const series = top.map((id) => ({
    id,
    label: id,
    points: trendPointsFromMap(spine, byId.get(id) ?? new Map(), range.grain),
  }));
  if (rest.size > 0) {
    const otherMap = new Map<string, number>();
    for (const id of rest) {
      const source = byId.get(id);
      if (!source) continue;
      for (const [bucket, value] of source) {
        otherMap.set(bucket, (otherMap.get(bucket) ?? 0) + value);
      }
    }
    series.push({
      id: "other",
      label: "Other",
      points: trendPointsFromMap(spine, otherMap, range.grain),
    });
  }
  return series.filter((item) => item.points.some((point) => point.value > 0));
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

function first(value: unknown) {
  return asRows(value)[0] ?? {};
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
