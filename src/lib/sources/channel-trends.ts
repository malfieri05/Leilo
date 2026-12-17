import type { Sql } from "@/lib/db";
import { accountRollupKeySql, accountRootJoinSql } from "@/lib/sources/account-hierarchy";
import { mergeHealthTypes, type HealthTypeRow } from "@/lib/sources/account-status";
import {
  distributorIndustryPredicate,
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedCustomerSql,
  resolvedIndustrySql,
} from "@/lib/sources/direct-model";
import { storeRegionSql } from "@/lib/sources/landed-state";
import { cityFromAccountAddress, type RegionKey, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { shiftMonths } from "@/lib/sources/cohort-retention";
import { enumerateBuckets } from "@/lib/sources/sales-overview-trends";
import {
  appendPriorOpenClip,
  bucketStamp,
  priorYearFetchFrom,
  trendGrain,
  trendPointsFromMap,
  type TrendGrain,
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
  locationCount: number;
  postalCode: string | null;
};

export type ActiveDistributorIndustry = {
  industry: string;
  count: number;
};

export type ActiveDistributorBreakdown = {
  total: number;
  industries: ActiveDistributorIndustry[];
  /** HubSpot companies with Type = Past Distributor (CRM, one per name). */
  pastDistributor: number;
  /** Last successful HubSpot sync_runs finish time (ISO), when available. */
  syncedAt: string | null;
};

export type HealthSnapshot = {
  lifetime: number;
  types: HealthTypeRow[];
  /** HubSpot companies with Type = Active Distributor, by Industry Type (CRM, not order-scoped). */
  activeDistributors?: ActiveDistributorBreakdown;
};

type Range = { from: string; to: string; grain: TrendGrain };

/** Store company state, with a full name or an address tail accepted. */
export function accountRegionSql(region: RegionKey, params: unknown[]) {
  return storeRegionSql(region, params);
}

export async function revenueTrendBuckets(sql: Sql, scope: ChannelScope, period: ResolvedPeriod, today: string) {
  const range = trendRange(period, today);
  const params = [...scope.params, queryFrom(range), range.to];
  const fromSlot = `$${params.length - 1}`;
  const toSlot = `$${params.length}`;
  const clip = appendPriorOpenClip(params, "o.ship_date", range.grain, range.to);
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(SUM(o.revenue), 0) AS revenue,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${clip}), 0) AS revenue_yoy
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

export type RetailerPresenceTrend = {
  locations: TrendPoint[];
  accounts: TrendPoint[];
  /** Distinct locations across the selected period (not the sum of monthly buckets). */
  periodLocations: number;
  /** Distinct parent/standalone accounts across the selected period. */
  periodAccounts: number;
};

export async function accountsTrendBuckets(
  sql: Sql,
  scope: ChannelScope,
  period: ResolvedPeriod,
  today: string,
): Promise<RetailerPresenceTrend> {
  const range = trendRange(period, today);
  const params = [...scope.params, queryFrom(range), range.to];
  const fromSlot = `$${params.length - 1}`;
  const toSlot = `$${params.length}`;
  const clip = appendPriorOpenClip(params, "o.ship_date", range.grain, range.to);
  const accountKey = `COALESCE(account_root_id(o.account_id), o.account_id)`;
  const retailerFilter = `AND NOT (${distributorIndustryPredicate()})
         ${excludeDistributorAccountSql("a.name")}`;
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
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
         AND o.ship_date >= ${fromSlot}::date
         AND o.ship_date <= ${toSlot}::date
         AND ${scope.whereSql}
         ${retailerFilter}
       GROUP BY 1
       ORDER BY 1`,
      params,
    ),
  );
  const periodParams = [...scope.params, range.from, range.to];
  const periodFrom = `$${periodParams.length - 1}`;
  const periodTo = `$${periodParams.length}`;
  const periodRow = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT COUNT(DISTINCT o.account_id)::int AS locations,
              COUNT(DISTINCT ${accountKey})::int AS accounts
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND a.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND o.ship_date >= ${periodFrom}::date
         AND o.ship_date <= ${periodTo}::date
         AND ${scope.whereSql}
         ${retailerFilter}`,
      periodParams,
    ),
  )[0];
  const periodLocations = num(periodRow?.locations);
  const periodAccounts = num(periodRow?.accounts);
  return {
    locations: alignPoints(rows, "locations", range),
    accounts: alignPoints(rows, "accounts", range),
    periodLocations,
    periodAccounts,
  };
}

export async function healthSnapshot(
  sql: Sql,
  scope: ChannelScope,
  period: ResolvedPeriod,
  today: string,
): Promise<HealthSnapshot> {
  const asOf = period.to ?? today;
  const priorAsOf = period.compareTo;
  const [storedRows, asOfRows] = await Promise.all([
    asRows(
      await sql.query(
        `WITH ${hubspotIndustryCte()},
         rolled AS (
           SELECT a.id,
                  COALESCE(NULLIF(btrim(${resolvedCustomerSql()}), ''), '') AS customer_type
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           ${hubspotIndustryJoin()}
           WHERE o.organization_id = $1
             AND o.ship_date IS NOT NULL
             AND ${scope.whereSql}
           GROUP BY a.id, 2
         )
         SELECT customer_type, COUNT(*)::int AS count
         FROM rolled
         GROUP BY 1
         ORDER BY count DESC, customer_type`,
        scope.params,
      ),
    ),
    trackedTypeRows(sql, scope, asOf, priorAsOf),
  ]);
  const stored = storedRows.map((row) => ({
    type: text(row.customer_type) || "No type",
    count: num(row.count),
  }));
  return {
    lifetime: stored.reduce((sum, row) => sum + row.count, 0),
    types: mergeHealthTypes(stored, asOfRows.current, priorAsOf ? asOfRows.prior : null),
  };
}

/** shortcut: HubSpot Type has no history; rebuild Key/New/Mature/At Risk from order recency as of the period end */
async function trackedTypeRows(sql: Sql, scope: ChannelScope, asOf: string, priorAsOf: string | null) {
  const params = [...scope.params, asOf];
  const asOfSlot = `$${params.length}`;
  let priorSelect = "";
  if (priorAsOf) {
    params.push(priorAsOf);
    const priorSlot = `$${params.length}`;
    priorSelect = `
      UNION ALL
      SELECT 'prior' AS side, ${trackedTypeCase("prior_orders", "prior_last", priorSlot)} AS type, COUNT(*)::int AS count
      FROM rolled
      WHERE ${trackedTypeCase("prior_orders", "prior_last", priorSlot)} IS NOT NULL
      GROUP BY 2`;
  }
  const priorCols = priorAsOf
    ? `, COUNT(*) FILTER (WHERE o.ship_date <= $${params.length}::date)::int AS prior_orders,
       MAX(o.ship_date) FILTER (WHERE o.ship_date <= $${params.length}::date) AS prior_last`
    : "";
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       rolled AS (
         SELECT a.id,
                COUNT(*) FILTER (WHERE o.ship_date <= ${asOfSlot}::date)::int AS current_orders,
                MAX(o.ship_date) FILTER (WHERE o.ship_date <= ${asOfSlot}::date) AS current_last
                ${priorCols}
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${scope.whereSql}
         GROUP BY a.id
       )
       SELECT 'current' AS side, ${trackedTypeCase("current_orders", "current_last", asOfSlot)} AS type, COUNT(*)::int AS count
       FROM rolled
       WHERE ${trackedTypeCase("current_orders", "current_last", asOfSlot)} IS NOT NULL
       GROUP BY 2
       ${priorSelect}`,
      params,
    ),
  );
  const current: { type: string; count: number }[] = [];
  const prior: { type: string; count: number }[] = [];
  for (const row of rows) {
    const item = { type: text(row.type), count: num(row.count) };
    if (!item.type) continue;
    if (text(row.side) === "prior") prior.push(item);
    else current.push(item);
  }
  return { current, prior };
}

export function trackedTypeCase(ordersCol: string, lastCol: string, asOfSlot: string) {
  return `CASE
    WHEN ${lastCol} IS NULL OR ${ordersCol} < 1 THEN NULL
    WHEN (${asOfSlot}::date - ${lastCol}) >= 180 THEN NULL
    WHEN (${asOfSlot}::date - ${lastCol}) >= 120 THEN 'At Risk Customer'
    WHEN ${ordersCol} >= 16 THEN 'Key Customer'
    WHEN ${ordersCol} >= 3 THEN 'Mature Customer'
    ELSE 'New Customer'
  END`;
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
  const clip = appendPriorOpenClip(params, "o.ship_date", range.grain, range.to);
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT date_trunc('${range.grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), 'Needs a type') AS industry,
              COALESCE(SUM(o.revenue), 0) AS revenue,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${clip}), 0) AS revenue_yoy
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

/** Each store company on the order. Same window as {@link topAccountLeaders}. */
export async function topAccounts(
  sql: Sql,
  scope: ChannelScope,
  period: ResolvedPeriod,
  today: string,
): Promise<TopAccountRow[]> {
  const window = leaderWindow(scope, period, today);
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
           AND ${window.sql}
           AND l.revenue > 0
           AND ${scope.whereSql}
         GROUP BY o.account_id
       )
       SELECT
         a.name,
         NULLIF(btrim(a.address), '') AS address,
         NULLIF(btrim(a.region), '') AS state,
         NULLIF(btrim(a.postal_code), '') AS postal_code,
         NULLIF(btrim(${resolvedIndustrySql()}), '') AS industry_type,
         COALESCE(SUM(o.revenue), 0) AS revenue,
         COALESCE(MAX(sk.sku_count), 0)::int AS sku_count
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       LEFT JOIN sku_counts sk ON sk.account_id = a.id
       WHERE o.organization_id = $1
         AND ${window.sql}
         AND ${scope.whereSql}
       GROUP BY a.id, a.name, a.address, a.region, a.postal_code, 5
       HAVING COALESCE(SUM(o.revenue), 0) > 0
       ORDER BY revenue DESC, a.name
       LIMIT 40`,
      window.params,
    ),
  );
  return rows.map((row) => ({
    name: text(row.name) || "Unnamed account",
    city: cityFromAccountAddress(text(row.address) || null),
    state: text(row.state) || null,
    revenue: num(row.revenue),
    skuCount: num(row.sku_count),
    industryType: text(row.industry_type) || null,
    locationCount: 1,
    postalCode: text(row.postal_code) || null,
  }));
}

/** Store revenue rolled to the HubSpot parent. Independents stay one row. */
export async function topAccountLeaders(
  sql: Sql,
  scope: ChannelScope,
  period: ResolvedPeriod,
  today: string,
): Promise<TopAccountRow[]> {
  const window = leaderWindow(scope, period, today);
  const rollup = accountRollupKeySql("a");
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       sku_counts AS (
         SELECT ${rollup} AS rollup_key,
                COUNT(DISTINCT NULLIF(btrim(l.sku), ''))::int AS sku_count
         FROM orders o
         JOIN order_lines l ON l.order_id = o.id
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND ${window.sql}
           AND l.revenue > 0
           AND ${scope.whereSql}
         GROUP BY 1
       )
       SELECT
         COALESCE(NULLIF(btrim(MAX(parent.name)), ''), NULLIF(btrim(MAX(a.chain_name)), ''), MAX(a.name)) AS name,
         COALESCE(NULLIF(btrim(MAX(parent.industry_type)), ''), NULLIF(btrim(MAX(${resolvedIndustrySql()})), ''), '') AS industry_type,
         COUNT(DISTINCT a.id)::int AS location_count,
         COALESCE(SUM(o.revenue), 0) AS revenue,
         COALESCE(MAX(sk.sku_count), 0)::int AS sku_count
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${accountRootJoinSql("a")}
       ${hubspotIndustryJoin()}
       LEFT JOIN sku_counts sk ON sk.rollup_key = ${rollup}
       WHERE o.organization_id = $1
         AND ${window.sql}
         AND ${scope.whereSql}
       GROUP BY ${rollup}
       HAVING COALESCE(SUM(o.revenue), 0) > 0
       ORDER BY revenue DESC, 1
       LIMIT 40`,
      window.params,
    ),
  );
  return rows.map((row) => ({
    name: text(row.name) || "Unnamed account",
    city: null,
    state: null,
    revenue: num(row.revenue),
    skuCount: num(row.sku_count),
    industryType: text(row.industry_type) || null,
    locationCount: num(row.location_count),
    postalCode: null,
  }));
}

function leaderWindow(scope: ChannelScope, period: ResolvedPeriod, today: string) {
  const range = trendRange(period, today);
  const params = [...scope.params, range.from, range.to];
  const fromSlot = `$${params.length - 1}`;
  const toSlot = `$${params.length}`;
  return {
    params,
    sql: `o.ship_date >= ${fromSlot}::date AND o.ship_date <= ${toSlot}::date`,
  };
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
  const priorByBucket = new Map<string, number>();
  for (const row of rows) {
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    byBucket.set(bucket, num(row[valueKey]));
    priorByBucket.set(bucket, num(row[`${valueKey}_yoy`]));
  }
  return trendPointsFromMap(
    enumerateBuckets(range.from, range.to, range.grain),
    byBucket,
    range.grain,
    priorByBucket,
    range.to,
  );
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
  const priorById = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const id = text(row[idKey]) || "Other";
    const bucket = bucketStamp(row.bucket);
    if (!bucket) continue;
    const value = num(row[valueKey]);
    if (display.has(bucket)) totals.set(id, (totals.get(id) ?? 0) + value);
    const series = byId.get(id) ?? new Map<string, number>();
    series.set(bucket, (series.get(bucket) ?? 0) + value);
    byId.set(id, series);
    const prior = priorById.get(id) ?? new Map<string, number>();
    prior.set(bucket, (prior.get(bucket) ?? 0) + num(row[`${valueKey}_yoy`]));
    priorById.set(id, prior);
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = ranked.slice(0, limit).map(([id]) => id);
  const rest = new Set(ranked.slice(limit).map(([id]) => id));
  const series = top.map((id) => ({
    id,
    label: id,
    points: trendPointsFromMap(spine, byId.get(id) ?? new Map(), range.grain, priorById.get(id) ?? new Map(), range.to),
  }));
  if (rest.size > 0) {
    const otherMap = new Map<string, number>();
    const otherPrior = new Map<string, number>();
    for (const id of rest) {
      const source = byId.get(id);
      const priorSource = priorById.get(id);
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
      points: trendPointsFromMap(spine, otherMap, range.grain, otherPrior, range.to),
    });
  }
  return series.filter((item) => item.points.some((point) => point.value > 0));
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
