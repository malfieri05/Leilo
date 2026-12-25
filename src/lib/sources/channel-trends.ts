import { podCountColumnsSql, podCountCteSql } from "@/lib/sources/channel-pods";
import type { LeaderRunRate } from "@/lib/sources/leader-shares";
import { companyLocationHref, rollupHref } from "@/lib/directory/links";
import type { Sql } from "@/lib/db";
import { accountRollupKeySql, accountRootJoinSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { customerTypeLabel, mergeHealthTypes, type HealthTypeRow } from "@/lib/sources/account-status";
import {
  companyOrderingMethodSql,
  distributorIndustryPredicate,
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedCustomerSql,
  resolvedIndustrySql,
} from "@/lib/sources/direct-model";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import { storeRegionSql } from "@/lib/sources/landed-state";
import { cityFromAccountAddress, type RegionKey, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { shiftMonths } from "@/lib/sources/cohort-retention";
import { customerTypeSeries, enumerateBuckets, monthAsOfDates } from "@/lib/sources/sales-overview-trends";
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
  /** Page the name opens: the location page, or the account page for a rolled-up row. */
  href: string | null;
  city: string | null;
  state: string | null;
  revenue: number;
  /** Can and Kava powder PODs (flavors carried), and Kava extract and flakes PODs (locations), in the leader window. Never added together. */
  canPods: number;
  mixPods: number;
  extractPods: number;
  flakesPods: number;
  /** Bought cans whose flavor was not reported. */
  cansUnreported: boolean;
  industryType: string | null;
  locationCount: number;
  postalCode: string | null;
  /** The company id for a location row, or the roll-up key for an account row. */
  key?: string;
  /** Account rows: the average of the locations' monthly revenue in this channel. See leaderRunRates. */
  runRate?: LeaderRunRate | null;
  /** Share of all-channel Leaders revenue (fraction), and of the channel's. See src/lib/sources/leader-shares.ts. */
  shareOfTotal?: number | null;
  shareOfChannel?: number | null;
  /** All Channels only: the channel with the most revenue, which "% of channel revenue" uses. */
  mainChannel?: string | null;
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

export type ChannelOrderingMethod = "Direct" | "KEHE" | "DSD" | "UNFI";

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
  const accountKey = accountRollupKeySql("a");
  const retailerFilter = `AND NOT (${distributorIndustryPredicate()})
         ${excludeDistributorAccountSql("a")}`;
  const rows = asRows(
    await sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()}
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
  const storedParams = [...scope.params, asOf];
  const storedAsOfSlot = `$${storedParams.length}`;
  const [storedRows, asOfRows] = await Promise.all([
    sql.query(
        `WITH ${hubspotIndustryCte()},
         rolled AS (
           SELECT a.id,
                  COALESCE(NULLIF(btrim(${resolvedCustomerSql()}), ''), '') AS customer_type,
                  COUNT(*) FILTER (WHERE o.ship_date <= ${storedAsOfSlot}::date)::int AS current_orders,
                  MAX(o.ship_date) FILTER (WHERE o.ship_date <= ${storedAsOfSlot}::date) AS current_last
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           ${hubspotIndustryJoin()}
           WHERE o.organization_id = $1
             AND o.ship_date IS NOT NULL
             AND ${scope.whereSql}
           GROUP BY a.id, 2
         )
         SELECT customer_type,
                COUNT(*)::int AS count,
                COUNT(*) FILTER (WHERE ${trackedTypeCase("current_orders", "current_last", storedAsOfSlot)} IS NULL)::int AS untracked_count
         FROM rolled
         GROUP BY 1
         ORDER BY count DESC, customer_type`,
        storedParams,
      ).then(asRows),
    trackedTypeRows(sql, scope, asOf, priorAsOf),
  ]);
  const stored = storedRows.map((row) => ({
    type: text(row.customer_type) || "No type",
    count: num(row.count),
    untrackedCount: num(row.untracked_count),
  }));
  // A location already counted as Key, Mature, New, or At Risk is not also counted as Past Customer.
  const forTiles = stored.map((row) =>
    customerTypeLabel(row.type) === "Past Customer" ? { type: row.type, count: row.untrackedCount } : row,
  );
  return {
    lifetime: stored.reduce((sum, row) => sum + row.count, 0),
    types: mergeHealthTypes(forTiles, asOfRows.current, priorAsOf ? asOfRows.prior : null),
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

/**
 * Channel customer cards. Lifetime stays the order-based count for the tab.
 * Key, Mature, New, and At Risk use the same order-count and recency rules as
 * Sales Overview, limited to companies whose ordering method includes this tab,
 * and compared with the prior-year date. Past stays the current HubSpot Type.
 */
export async function channelOrderingHealth(
  sql: Sql,
  scope: ChannelScope,
  period: ResolvedPeriod,
  today: string,
  region: RegionKey,
  method: ChannelOrderingMethod,
): Promise<HealthSnapshot> {
  const typeScope = channelCustomerScope(String(scope.params[0]), region, method);
  const [lifetime, types] = await Promise.all([
    healthSnapshot(sql, scope, period, today),
    healthSnapshot(sql, typeScope, period, today),
  ]);
  return { lifetime: lifetime.lifetime, types: types.types };
}

function channelCustomerScope(organizationId: string, region: RegionKey, method: ChannelOrderingMethod): ChannelScope {
  const params: unknown[] = [organizationId, method];
  const regionSql = storeRegionSql(region, params);
  return {
    params,
    whereSql: `${channelCustomerOrderSql(method)} AND ${companyOrderingMethodSql("$2")} ${regionSql}`,
  };
}

/** Month-end series for one channel. Companies must include the tab ordering method. */
export async function channelCustomerTypeTrend(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  method: ChannelOrderingMethod,
  period: ResolvedPeriod,
  today: string,
): Promise<TrendSeries[]> {
  const range = trendRange(period, today);
  const asOfDates = monthAsOfDates(range.from, range.to);
  const spine = enumerateBuckets(range.from, range.to, "month");
  const rows = await channelCustomerTypeMonths(sql, organizationId, region, method, asOfDates);
  return customerTypeSeries(rows, spine, range.to);
}

async function channelCustomerTypeMonths(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  method: ChannelOrderingMethod,
  asOfDates: string[],
) {
  if (asOfDates.length === 0) return [];
  const params: unknown[] = [organizationId, asOfDates, method];
  const regionSql = storeRegionSql(region, params);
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
           AND ${channelCustomerOrderSql(method)}
           AND ${companyOrderingMethodSql("$3")}
           ${regionSql}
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

function channelCustomerOrderSql(method: ChannelOrderingMethod) {
  if (method === "Direct") {
    return `o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct'`;
  }
  return channelThroughPredicate(method);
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
  // Grouped by the expression, not its column number, so adding a column can't point the GROUP BY at the wrong one.
  const industry = `NULLIF(btrim(${resolvedIndustrySql()}), '')`;
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       ${podCountCteSql({
         name: "sku_counts",
         key: "o.account_id",
         from: `orders o JOIN accounts a ON a.id = o.account_id ${hubspotIndustryJoin()}`,
         where: `o.organization_id = $1 AND ${window.sql} AND ${scope.whereSql}`,
       })}
       SELECT
         a.id::text AS id,
         a.name,
         NULLIF(btrim(a.address), '') AS address,
         NULLIF(btrim(a.region), '') AS state,
         NULLIF(btrim(a.postal_code), '') AS postal_code,
         ${industry} AS industry_type,
         COALESCE(SUM(o.revenue), 0) AS revenue,
         ${podCountColumnsSql("sk")}
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       LEFT JOIN sku_counts sk ON sk.pod_key = a.id
       WHERE o.organization_id = $1
         AND ${window.sql}
         AND ${scope.whereSql}
       GROUP BY a.id, a.name, a.address, a.region, a.postal_code, ${industry}
       HAVING COALESCE(SUM(o.revenue), 0) > 0
       ORDER BY revenue DESC, a.name
       LIMIT 40`,
      window.params,
    ),
  );
  return rows.map((row) => ({
    key: text(row.id),
    name: text(row.name) || "Unnamed account",
    href: companyLocationHref(text(row.id)),
    city: cityFromAccountAddress(text(row.address) || null),
    state: text(row.state) || null,
    revenue: num(row.revenue),
    canPods: num(row.can_pods),
    mixPods: num(row.mix_pods),
    extractPods: num(row.extract_pods),
    flakesPods: num(row.flakes_pods),
    cansUnreported: row.cans_unreported === true,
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
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()},
       ${podCountCteSql({
         name: "sku_counts",
         key: rollup,
         from: `orders o JOIN accounts a ON a.id = o.account_id ${hubspotIndustryJoin()}`,
         where: `o.organization_id = $1 AND ${window.sql} AND ${scope.whereSql}`,
       })}
       SELECT
         ${rollup} AS rollup_key,
         COALESCE(NULLIF(btrim(MAX(parent.name)), ''), NULLIF(btrim(MAX(a.chain_name)), ''), MAX(a.name)) AS name,
         COALESCE(NULLIF(btrim(MAX(parent.industry_type)), ''), NULLIF(btrim(MAX(${resolvedIndustrySql()})), ''), '') AS industry_type,
         COUNT(DISTINCT a.id)::int AS location_count,
         COALESCE(SUM(o.revenue), 0) AS revenue,
         ${podCountColumnsSql("sk")}
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${accountRootJoinSql("a")}
       ${hubspotIndustryJoin()}
       LEFT JOIN sku_counts sk ON sk.pod_key = ${rollup}
       WHERE o.organization_id = $1
         AND ${window.sql}
         AND ${scope.whereSql}
       GROUP BY ${rollup}
       HAVING COALESCE(SUM(o.revenue), 0) > 0
       ORDER BY revenue DESC, 2
       LIMIT 40`,
      window.params,
    ),
  );
  return rows.map((row) => ({
    key: text(row.rollup_key),
    name: text(row.name) || "Unnamed account",
    href: rollupHref(text(row.rollup_key)),
    city: null,
    state: null,
    revenue: num(row.revenue),
    canPods: num(row.can_pods),
    mixPods: num(row.mix_pods),
    extractPods: num(row.extract_pods),
    flakesPods: num(row.flakes_pods),
    cansUnreported: row.cans_unreported === true,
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
