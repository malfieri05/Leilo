import type { Sql } from "@/lib/db";
import { hubspotRetailerPaidSql, hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import {
  distributorIndustryPredicate,
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedCustomerSql,
} from "@/lib/sources/direct-model";
import { retailerRevenueOrderSql } from "@/lib/sources/account-status";
import { accountRollupKeySql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { overviewLandedSql, shipStateRegionSql } from "@/lib/sources/landed-state";
import {
  productFamilies,
  productFamily,
  type ProductFamily,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";
import {
  appendPriorOpenClip,
  bucketStamp,
  priorYearFetchFrom,
  sumTrendSeries,
  trendGrain,
  trendPointsFromMap,
  type SalesTrends,
  type TrendGrain,
  type TrendPoint,
  type TrendSeries,
} from "@/lib/sources/trend-buckets";
import { shiftMonths } from "@/lib/sources/cohort-retention";

export type { SalesTrends, TrendSeries };

const CHANNELS = ["Direct", "DSD", "KEHE", "UNFI"] as const;

/** Bucket starts from `from` through `to`, matching Postgres date_trunc day, week (Monday), or month. */
export function enumerateBuckets(from: string, to: string, grain: TrendGrain) {
  const buckets: string[] = [];
  let cursor = grain === "month" ? `${from.slice(0, 7)}-01` : grain === "week" ? mondayOf(from) : from;
  const end = grain === "month" ? `${to.slice(0, 7)}-01` : grain === "week" ? mondayOf(to) : to;
  let guard = 0;
  while (cursor <= end && guard < 400) {
    buckets.push(cursor);
    cursor = grain === "month" ? shiftMonths(cursor, 1) : grain === "week" ? addDays(cursor, 7) : addDays(cursor, 1);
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
  const monthSpine = enumerateBuckets(range.from, range.to, "month");
  const [channels, retailerPresence, skuRows, skuNames, customerRows] = await Promise.all([
    channelRevenue(sql, organizationId, query, fetchRange),
    retailerPresenceCounts(sql, organizationId, query, fetchRange, range),
    skuBuckets(sql, organizationId, query, fetchRange),
    loadSkuDisplayMap(sql, organizationId),
    customerTypeMonths(sql, organizationId, query, monthAsOfDates(range.from, range.to)),
  ]);
  const spine = enumerateBuckets(range.from, range.to, range.grain);
  return {
    channels: seriesFromRows(CHANNELS.map((id) => ({ id, label: id })), channels, "channel", "revenue", spine, range.grain, range.to),
    accounts: pointsFromRows(retailerPresence.rows, "locations", spine, range.grain, range.to),
    accountParents: pointsFromRows(retailerPresence.rows, "accounts", spine, range.grain, range.to),
    periodLocations: retailerPresence.periodLocations,
    periodAccounts: retailerPresence.periodAccounts,
    skus: topSkuSeries(skuRows, skuNames, spine, range.grain, range.to),
    families: familySeries(skuRows, spine, range.grain, range.to),
    customerTypes: customerTypeSeries(customerRows, monthSpine, range.to),
  };
}

const CUSTOMER_TYPE_SERIES = [
  { id: "lifetime", label: "Lifetime locations", key: "lifetime" },
  { id: "total", label: "Total customer locations", key: "total" },
  { id: "key", label: "Key locations", key: "key" },
  { id: "mature", label: "Mature locations", key: "mature" },
  { id: "new", label: "New locations", key: "new" },
  { id: "at-risk", label: "At-risk locations", key: "at_risk" },
  { id: "past", label: "Past customer locations", key: "past" },
] as const;

/** Last day of each month in range, clipped to the period end. */
export function monthAsOfDates(from: string, to: string) {
  return enumerateBuckets(from, to, "month").map((start) => {
    const [year, month] = start.split("-").map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthEnd = `${start.slice(0, 7)}-${String(lastDay).padStart(2, "0")}`;
    return monthEnd < to ? monthEnd : to;
  });
}

async function customerTypeMonths(sql: Sql, organizationId: string, query: SalesQuery, asOfDates: string[]) {
  if (asOfDates.length === 0) return [];
  const params: unknown[] = [organizationId, asOfDates];
  const region = overviewLandedSql(query.region, params);
  const scope = `${retailerRevenueOrderSql("o")} ${region} ${excludeDistributorAccountSql("a.name")}`;
  const customerType = `lower(btrim(${resolvedCustomerSql()}))`;
  return asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       months AS (
         SELECT unnest($2::date[]) AS as_of
       ),
       scoped AS (
         SELECT o.account_id AS id,
                o.ship_date,
                ${customerType} AS customer_type
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND o.account_id IS NOT NULL
           AND o.ship_date IS NOT NULL
           AND ${scope}
       ),
       rolled AS (
         SELECT m.as_of,
                s.id,
                COUNT(*)::int AS orders,
                MAX(s.ship_date) AS last_ship,
                MIN(s.customer_type) AS customer_type
         FROM months m
         JOIN scoped s ON s.ship_date <= m.as_of
         GROUP BY m.as_of, s.id
       )
       SELECT as_of,
              COUNT(*)::int AS lifetime,
              COUNT(*) FILTER (WHERE tracked IS NOT NULL)::int AS total,
              COUNT(*) FILTER (WHERE tracked = 'Key Customer')::int AS key,
              COUNT(*) FILTER (WHERE tracked = 'Mature Customer')::int AS mature,
              COUNT(*) FILTER (WHERE tracked = 'New Customer')::int AS new,
              COUNT(*) FILTER (WHERE tracked = 'At Risk Customer')::int AS at_risk,
              COUNT(*) FILTER (WHERE customer_type = 'past customer' AND tracked IS NULL)::int AS past
       FROM (
         SELECT rolled.*,
                CASE
                  WHEN last_ship IS NULL OR orders < 1 THEN NULL
                  WHEN (as_of - last_ship) >= 180 THEN NULL
                  WHEN (as_of - last_ship) >= 120 THEN 'At Risk Customer'
                  WHEN orders >= 16 THEN 'Key Customer'
                  WHEN orders >= 3 THEN 'Mature Customer'
                  ELSE 'New Customer'
                END AS tracked
         FROM rolled
       ) classified
       GROUP BY as_of
       ORDER BY as_of`,
      params,
    ),
  );
}

export function customerTypeSeries(rows: Record<string, unknown>[], spine: string[], rangeTo: string): TrendSeries[] {
  const byKey = new Map<string, Map<string, number>>(CUSTOMER_TYPE_SERIES.map((item) => [item.key, new Map()]));
  for (const row of rows) {
    const asOf = bucketStamp(row.as_of);
    if (!asOf) continue;
    const bucket = `${asOf.slice(0, 7)}-01`;
    for (const item of CUSTOMER_TYPE_SERIES) {
      byKey.get(item.key)?.set(bucket, num(row[item.key]));
    }
  }
  return CUSTOMER_TYPE_SERIES.map((item) => ({
    id: item.id,
    label: item.label,
    points: trendPointsFromMap(spine, byKey.get(item.key) ?? new Map(), "month", new Map(), rangeTo),
  }));
}

/** Method-card sparkline. Same channel rows as the trends chart, without account or SKU series. */
export async function loadOverviewChannelSparkline(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<TrendPoint[]> {
  const range = trendRange(period, today);
  const fetchRange: Range = { ...range, from: priorYearFetchFrom(range.from, range.grain) };
  const channels = await channelRevenue(sql, organizationId, query, fetchRange);
  const spine = enumerateBuckets(range.from, range.to, range.grain);
  const series = seriesFromRows(
    [...CHANNELS, "Unclassified"].map((id) => ({ id, label: id })),
    channels,
    "channel",
    "revenue",
    spine,
    range.grain,
    range.to,
  );
  return sumTrendSeries(series);
}

type Range = { from: string; to: string; grain: TrendGrain };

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
  const scope = trendScope(query, params);
  const clip = appendPriorOpenClip(params, "o.ship_date", range.grain, range.to);
  const channel = hubspotSalesToChannelSql();
  return asRows(
    await sql.query(
      `SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              ${channel} AS channel,
              COALESCE(SUM(o.revenue), 0) AS revenue,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${clip}), 0) AS revenue_yoy
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date >= $2::date
         AND o.ship_date <= $3::date
         AND COALESCE(o.revenue, 0) > 0
         ${scope}
       GROUP BY 1, 2
       ORDER BY 1`,
      params,
    ),
  );
}

/**
 * Retailers who ordered: Direct + KEHE/DSD/UNFI through.
 * Excludes distributor industry types and KEHE/UNFI/DSD partner company names.
 * Locations = order company; accounts = HubSpot parent (or standalone).
 */
async function retailerPresenceCounts(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  fetchRange: Range,
  periodRange: Range,
) {
  const params: unknown[] = [organizationId, fetchRange.from, fetchRange.to];
  const scope = retailerPresenceScope(query, params);
  const clip = appendPriorOpenClip(params, "o.ship_date", fetchRange.grain, fetchRange.to);
  const accountKey = accountRollupKeySql("a");
  const retailerFilter = `AND NOT (${distributorIndustryPredicate()})
         ${excludeDistributorAccountSql("a.name")}`;
  const rows = asRows(
    await sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()}
       SELECT date_trunc('${fetchRange.grain}', o.ship_date::timestamp)::date AS bucket,
              COUNT(DISTINCT o.account_id)::int AS locations,
              COUNT(DISTINCT o.account_id) FILTER (WHERE ${clip})::int AS locations_yoy,
              COUNT(DISTINCT ${accountKey})::int AS accounts,
              COUNT(DISTINCT ${accountKey}) FILTER (WHERE ${clip})::int AS accounts_yoy
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND a.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND o.ship_date >= $2::date
         AND o.ship_date <= $3::date
         ${scope}
         ${retailerFilter}
       GROUP BY 1
       ORDER BY 1`,
      params,
    ),
  );
  const periodParams: unknown[] = [organizationId, periodRange.from, periodRange.to];
  const periodScope = retailerPresenceScope(query, periodParams);
  const periodRow = asRows(
    await sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()}
       SELECT COUNT(DISTINCT o.account_id)::int AS locations,
              COUNT(DISTINCT ${accountKey})::int AS accounts
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND a.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND o.ship_date >= $2::date
         AND o.ship_date <= $3::date
         ${periodScope}
         ${retailerFilter}`,
      periodParams,
    ),
  )[0];
  const periodLocations = num(periodRow?.locations);
  const periodAccounts = num(periodRow?.accounts);

  return { rows, periodLocations, periodAccounts };
}

/** Direct + through KEHE/DSD/UNFI. Region uses overview landed (store state). */
function retailerPresenceScope(query: SalesQuery, params: unknown[]) {
  if (query.region === "nationwide") {
    return `AND ${hubspotRetailerPaidSql("o")}`;
  }
  return overviewLandedSql(query.region, params);
}

async function skuBuckets(sql: Sql, organizationId: string, query: SalesQuery, range: Range) {
  const params: unknown[] = [organizationId, range.from, range.to];
  const scope = trendScope(query, params);
  const clip = appendPriorOpenClip(params, "o.ship_date", range.grain, range.to);
  return asRows(
    await sql.query(
      `SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(NULLIF(btrim(l.sku), ''), '') AS sku,
              COALESCE(l.product_type, '') AS title,
              SUM(l.revenue) AS revenue,
              COALESCE(SUM(l.revenue) FILTER (WHERE ${clip}), 0) AS revenue_yoy
       FROM order_lines l
       JOIN orders o ON o.id = l.order_id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date >= $2::date
         AND o.ship_date <= $3::date
         AND l.revenue > 0
         ${scope}
       GROUP BY 1, 2, 3`,
      params,
    ),
  );
}

function topSkuSeries(
  rows: Record<string, unknown>[],
  skuNames: Awaited<ReturnType<typeof loadSkuDisplayMap>>,
  spine: string[],
  grain: TrendGrain,
  rangeTo: string,
): TrendSeries[] {
  const totals = new Map<string, { label: string; revenue: number }>();
  const bySku = new Map<string, Map<string, number>>();
  const priorBySku = new Map<string, Map<string, number>>();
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
    const prior = priorBySku.get(key) ?? new Map<string, number>();
    prior.set(bucket, (prior.get(bucket) ?? 0) + num(row.revenue_yoy));
    priorBySku.set(key, prior);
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
    points: trendPointsFromMap(spine, bySku.get(item.label) ?? new Map(), grain, priorBySku.get(item.label) ?? new Map(), rangeTo),
  }));
  if (rest.size > 0) {
    const otherMap = new Map<string, number>();
    const otherPrior = new Map<string, number>();
    for (const label of rest) {
      const source = bySku.get(label);
      const priorSource = priorBySku.get(label);
      if (source) {
        for (const [bucket, value] of source) otherMap.set(bucket, (otherMap.get(bucket) ?? 0) + value);
      }
      if (priorSource) {
        for (const [bucket, value] of priorSource) otherPrior.set(bucket, (otherPrior.get(bucket) ?? 0) + value);
      }
    }
    series.push({
      id: "other",
      label: "Other",
      points: trendPointsFromMap(spine, otherMap, grain, otherPrior, rangeTo),
    });
  }
  return series.filter((item) => item.points.some((point) => point.value > 0));
}

function familySeries(rows: Record<string, unknown>[], spine: string[], grain: TrendGrain, rangeTo: string): TrendSeries[] {
  const byFamily = new Map<ProductFamily, Map<string, number>>(productFamilies.map((family) => [family, new Map()]));
  const priorByFamily = new Map<ProductFamily, Map<string, number>>(productFamilies.map((family) => [family, new Map()]));
  for (const row of rows) {
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    const family = productFamily(text(row.sku) || null, text(row.title) || null);
    const series = byFamily.get(family) ?? new Map<string, number>();
    series.set(bucket, (series.get(bucket) ?? 0) + num(row.revenue));
    byFamily.set(family, series);
    const prior = priorByFamily.get(family) ?? new Map<string, number>();
    prior.set(bucket, (prior.get(bucket) ?? 0) + num(row.revenue_yoy));
    priorByFamily.set(family, prior);
  }
  return productFamilies
    .map((family) => ({
      id: family,
      label: family,
      points: trendPointsFromMap(spine, byFamily.get(family) ?? new Map(), grain, priorByFamily.get(family) ?? new Map(), rangeTo),
    }))
    .filter((item) => item.points.some((point) => point.value > 0));
}

function seriesFromRows(
  catalog: { id: string; label: string }[],
  rows: Record<string, unknown>[],
  idKey: string,
  valueKey: string,
  spine: string[],
  grain: TrendGrain,
  rangeTo: string,
): TrendSeries[] {
  const byId = new Map<string, Map<string, number>>();
  const priorById = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const id = text(row[idKey]);
    const bucket = bucketStamp(row.bucket);
    if (!id || !bucket) continue;
    const series = byId.get(id) ?? new Map<string, number>();
    series.set(bucket, (series.get(bucket) ?? 0) + num(row[valueKey]));
    byId.set(id, series);
    const prior = priorById.get(id) ?? new Map<string, number>();
    prior.set(bucket, (prior.get(bucket) ?? 0) + num(row[`${valueKey}_yoy`]));
    priorById.set(id, prior);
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
      points: trendPointsFromMap(spine, byId.get(item.id) ?? new Map(), grain, priorById.get(item.id) ?? new Map(), rangeTo),
    }));
}

function pointsFromRows(rows: Record<string, unknown>[], valueKey: string, spine: string[], grain: TrendGrain, rangeTo: string) {
  const byBucket = new Map<string, number>();
  const priorByBucket = new Map<string, number>();
  for (const row of rows) {
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    byBucket.set(bucket, num(row[valueKey]));
    priorByBucket.set(bucket, num(row[`${valueKey}_yoy`]));
  }
  return trendPointsFromMap(spine, byBucket, grain, priorByBucket, rangeTo);
}

function trendScope(query: SalesQuery, params: unknown[]) {
  const region = shipStateRegionSql(query.region, params);
  const channel = hubspotSalesToChannelSql();
  if (query.channel === "all") return `AND o.source = 'hubspot' AND ${channel} <> 'Other' ${region}`;
  const label = query.channel === "direct" ? "Direct" : query.channel.toUpperCase();
  return `AND o.source = 'hubspot' AND ${channel} = '${label}' ${region}`;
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
