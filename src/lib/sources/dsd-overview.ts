import { cacheLife, cacheTag } from "next/cache";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { mergeHealthTypes, type HealthTypeRow } from "@/lib/sources/account-status";
import { trackedTypeCase } from "@/lib/sources/channel-trends";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedIndustrySql } from "@/lib/sources/direct-model";
import { distributorFlowForChannel, type DistributorFlowRow } from "@/lib/sources/sales-to-through";
import { dsdThroughPredicate, partnerFilterSql } from "@/lib/sources/dsd-model";
import { DSD_PARTNERS, partnerLabel } from "@/lib/sources/dsd/partners";
import {
  productFamilies,
  productFamily,
  type ProductFamily,
  type RegionKey,
  type ResolvedPeriod,
} from "@/lib/sources/sales-overview-model";
import { accountRollupKeySql } from "@/lib/sources/account-hierarchy";
import {
  accountRegionSql,
  healthSnapshot,
  topAccountLeaders,
  topAccounts,
  type HealthSnapshot,
  type TopAccountRow,
} from "@/lib/sources/channel-trends";
import { enumerateBuckets } from "@/lib/sources/sales-overview-trends";
import {
  appendPriorOpenClip,
  bucketValueMap,
  priorYearFetchFrom,
  trendGrain,
  trendPointsFromMap,
  type TrendPoint,
} from "@/lib/sources/trend-buckets";
import { dateWindow as between } from "@/lib/sources/distributor-through-queries";
import { storeRegionSql } from "@/lib/sources/landed-state";

export type DsdPartnerRow = {
  slug: string;
  label: string;
  revenue: number;
  priorRevenue: number | null;
  syncedAt: string | null;
  /** Key, New, Mature, and At Risk customers of this partner. */
  types: HealthTypeRow[];
};

export type DsdOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      revenue: number;
      priorRevenue: number | null;
      locations: number;
      accounts: number;
      skusCarried: number;
      pods: number;
      revenueTrend: TrendPoint[];
      accountsTrend: TrendPoint[];
      distributors: DsdPartnerRow[];
      skus: { sku: string; revenue: number; pods: number }[];
      families: { family: ProductFamily; revenue: number }[];
      industry: { type: string; accounts: number; revenue: number; share: number }[];
      topRetailers: TopAccountRow[];
      accountLeaders: TopAccountRow[];
      health: HealthSnapshot;
      knownPartners: { slug: string; label: string }[];
      distributorFlow: DistributorFlowRow;
    };

type DsdReady = Extract<DsdOverview, { state: "ready" }>;

export type DsdHero = Pick<
  DsdReady,
  | "revenue"
  | "priorRevenue"
  | "locations"
  | "accounts"
  | "skusCarried"
  | "pods"
  | "revenueTrend"
  | "health"
  | "knownPartners"
  | "distributorFlow"
>;

export type DsdRest = Pick<
  DsdReady,
  | "revenueTrend"
  | "accountsTrend"
  | "distributors"
  | "skus"
  | "families"
  | "industry"
  | "topRetailers"
  | "accountLeaders"
>;

export type DsdBand<T> = { state: "no-database" } | { state: "error"; message: string } | ({ state: "ready" } & T);

export async function loadDsdOverview(
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
): Promise<DsdOverview> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const [hero, rest] = await Promise.all([cachedDsdHero(region, period, partner), cachedDsdRest(region, period, partner)]);
    return { state: "ready", ...hero, ...rest };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

export function loadDsdHero(region: RegionKey, period: ResolvedPeriod, partner: string | null) {
  return dsdBand(() => cachedDsdHero(region, period, partner));
}

export function loadDsdRest(region: RegionKey, period: ResolvedPeriod, partner: string | null) {
  return dsdBand(() => cachedDsdRest(region, period, partner));
}

function dsdBand<T>(load: () => Promise<T>): Promise<DsdBand<T>> {
  if (!hasDatabase() || !getSql()) return Promise.resolve({ state: "no-database" });
  return load()
    .then((data) => ({ state: "ready" as const, ...data }))
    .catch((error: unknown) => ({ state: "error" as const, message: publicError(error) }));
}

async function dsdDb() {
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  return { sql, organizationId };
}

function knownPartnerList(seen: string[]) {
  const known = new Map<string, string>(DSD_PARTNERS.map((item) => [item.slug, item.label]));
  for (const slug of seen) {
    if (!known.has(slug)) known.set(slug, partnerLabel(slug));
  }
  return [...known.entries()].map(([slug, label]) => ({ slug, label }));
}

async function cachedDsdHero(region: RegionKey, period: ResolvedPeriod, partner: string | null): Promise<DsdHero> {
  "use cache";
  cacheLife("hours");
  cacheTag("sales-reports");
  const { sql, organizationId } = await dsdDb();
  const today = new Date().toISOString().slice(0, 10);
  const scope = dsdScope(organizationId, region, partner);
  const [sales, seen, distributorFlow, revenueTrend, health] = await Promise.all([
    salesTotals(sql, organizationId, region, period, partner),
    seenPartners(sql, organizationId),
    distributorFlowForChannel(sql, organizationId, "DSD", region, period),
    cachedRevenueTrendBuckets(organizationId, region, period, partner, today),
    healthSnapshot(sql, scope, period, today),
  ]);
  return {
    revenue: sales.revenue,
    priorRevenue: period.compareFrom ? sales.priorRevenue : null,
    locations: sales.locations,
    accounts: sales.accounts,
    skusCarried: sales.skus,
    pods: sales.pods,
    revenueTrend,
    health,
    knownPartners: knownPartnerList(seen),
    distributorFlow,
  };
}

async function cachedDsdRest(region: RegionKey, period: ResolvedPeriod, partner: string | null): Promise<DsdRest> {
  "use cache";
  cacheLife("hours");
  cacheTag("sales-reports");
  const { sql, organizationId } = await dsdDb();
  const today = new Date().toISOString().slice(0, 10);
  const scope = dsdScope(organizationId, region, partner);
  const [cuts, distributors, industry, syncs, revenueTrend, accountsTrend, leaders, accountLeaders] = await Promise.all([
    skuCuts(sql, organizationId, region, period, partner),
    distributorTotals(sql, organizationId, region, period, partner),
    industryTotals(sql, organizationId, region, period, partner),
    syncTimes(sql, organizationId),
    cachedRevenueTrendBuckets(organizationId, region, period, partner, today),
    accountsTrendBuckets(sql, organizationId, region, period, partner, today),
    topAccounts(sql, scope, period, today),
    topAccountLeaders(sql, scope, period, today),
  ]);
  return {
    revenueTrend,
    accountsTrend,
    distributors: distributors.map((row) => ({ ...row, syncedAt: syncs.get(row.slug) ?? null })),
    skus: cuts.skus,
    families: cuts.families,
    industry,
    topRetailers: leaders,
    accountLeaders,
  };
}

function scope(region: RegionKey, partner: string | null, params: unknown[]) {
  return `${dsdThroughPredicate()} ${storeRegionSql(region, params)} ${partnerFilterSql(partner, params)}`;
}

function dsdScope(organizationId: string, region: RegionKey, partner: string | null) {
  const params: unknown[] = [organizationId];
  return { params, whereSql: `${dsdThroughPredicate()} ${accountRegionSql(region, params)} ${partnerFilterSql(partner, params)}` };
}

async function salesTotals(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
) {
  const params: unknown[] = [organizationId];
  const where = scope(region, partner, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const prior = between("o.ship_date", period.compareFrom, period.compareTo, params);
  const cutParams: unknown[] = [organizationId];
  const cutWhere = scope(region, partner, cutParams);
  const cutCurrent = between("o.ship_date", period.from, period.to, cutParams);
  const [money, cuts] = await Promise.all([
    sql.query(
      `SELECT
         COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${prior}), 0) AS prior_revenue,
         COUNT(DISTINCT o.account_id) FILTER (
           WHERE ${current} AND o.account_id IS NOT NULL
         )::int AS locations,
         COUNT(DISTINCT ${accountRollupKeySql("a")}) FILTER (
           WHERE ${current} AND o.account_id IS NOT NULL
         )::int AS accounts
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${where}`,
      params,
    ),
    sql.query(
      `SELECT
         COUNT(DISTINCT l.sku) FILTER (WHERE l.sku IS NOT NULL AND btrim(l.sku) <> '')::int AS skus,
         COUNT(DISTINCT (o.account_id::text || '|' || l.sku)) FILTER (
           WHERE o.account_id IS NOT NULL AND l.sku IS NOT NULL AND btrim(l.sku) <> ''
         )::int AS pods
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${cutWhere}
         AND ${cutCurrent}`,
      cutParams,
    ),
  ]).then(([moneyRows, cutRows]) => [first(moneyRows), first(cutRows)] as const);
  return {
    revenue: num(money.revenue),
    priorRevenue: num(money.prior_revenue),
    locations: num(money.locations),
    accounts: num(money.accounts),
    skus: num(cuts.skus),
    pods: num(cuts.pods),
  };
}

async function cachedRevenueTrendBuckets(
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
  today: string,
) {
  "use cache";
  cacheLife("hours");
  cacheTag("sales-reports");
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  return revenueTrendBuckets(sql, organizationId, region, period, partner, today);
}

async function revenueTrendBuckets(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
  today: string,
) {
  const params: unknown[] = [organizationId];
  const where = scope(region, partner, params);
  const grain = trendGrain(period);
  const fetchFrom = period.from ? priorYearFetchFrom(period.from, grain) : period.from;
  const current = between("o.ship_date", fetchFrom, period.to, params);
  const clip = appendPriorOpenClip(params, "o.ship_date", grain, period.to ?? today);
  const rows = asRows(
    await sql.query(
      `SELECT date_trunc('${grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(SUM(o.revenue), 0) AS revenue,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${clip}), 0) AS revenue_yoy
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND ${where}
         AND ${current}
       GROUP BY 1
       ORDER BY 1`,
      params,
    ),
  );
  return dsdTrendPoints(rows, "revenue", grain, period, period.to ?? today);
}

async function accountsTrendBuckets(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
  today: string,
) {
  const params: unknown[] = [organizationId];
  const where = scope(region, partner, params);
  const grain = trendGrain(period);
  const fetchFrom = period.from ? priorYearFetchFrom(period.from, grain) : period.from;
  const current = between("o.ship_date", fetchFrom, period.to, params);
  const clip = appendPriorOpenClip(params, "o.ship_date", grain, period.to ?? today);
  const rows = asRows(
    await sql.query(
      `SELECT date_trunc('${grain}', o.ship_date::timestamp)::date AS bucket,
              COUNT(DISTINCT o.account_id) FILTER (WHERE o.account_id IS NOT NULL)::int AS accounts,
              COUNT(DISTINCT o.account_id) FILTER (WHERE o.account_id IS NOT NULL AND ${clip})::int AS accounts_yoy
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND ${where}
         AND ${current}
       GROUP BY 1
       ORDER BY 1`,
      params,
    ),
  );
  return dsdTrendPoints(rows, "accounts", grain, period, period.to ?? today);
}

function dsdTrendPoints(
  rows: Record<string, unknown>[],
  valueKey: string,
  grain: "week" | "month",
  period: ResolvedPeriod,
  through: string,
) {
  const byBucket = bucketValueMap(rows, valueKey);
  const priorByBucket = bucketValueMap(rows, `${valueKey}_yoy`);
  if (period.from && period.to) {
    return trendPointsFromMap(enumerateBuckets(period.from, period.to, grain), byBucket, grain, priorByBucket, through);
  }
  return trendPointsFromMap([...byBucket.keys()].sort(), byBucket, grain, priorByBucket, through);
}

async function distributorTotals(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
) {
  const today = new Date().toISOString().slice(0, 10);
  const [rows, types] = await Promise.all([
    partnerRevenue(sql, organizationId, region, period, partner),
    partnerTypeCounts(sql, organizationId, region, period, partner, today),
  ]);
  return rows.map((row) => ({
    ...row,
    types: types.get(row.slug) ?? emptyPartnerTypes(period.compareTo != null),
  }));
}

async function partnerRevenue(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
) {
  const params: unknown[] = [organizationId];
  const where = scope(region, partner, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const prior = between("o.ship_date", period.compareFrom, period.compareTo, params);
  const rows = asRows(
    await sql.query(
      `SELECT COALESCE(NULLIF(btrim(o.partner), ''), 'unassigned') AS partner,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${prior}), 0) AS prior_revenue
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${where}
         AND o.ship_date IS NOT NULL
         AND (${current} OR ${prior})
       GROUP BY 1
       HAVING COUNT(*) FILTER (WHERE ${current}) > 0
       ORDER BY revenue DESC, 1`,
      params,
    ),
  );
  return rows.map((row) => ({
    slug: text(row.partner),
    label: partnerLabel(text(row.partner)),
    revenue: num(row.revenue),
    priorRevenue: period.compareFrom ? num(row.prior_revenue) : null,
  }));
}

async function partnerTypeCounts(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
  today: string,
) {
  const asOf = period.to ?? today;
  const priorAsOf = period.compareTo;
  const params: unknown[] = [organizationId];
  const where = scope(region, partner, params);
  params.push(asOf);
  const asOfSlot = `$${params.length}`;
  let priorCols = "";
  let priorSelect = "";
  if (priorAsOf) {
    params.push(priorAsOf);
    const priorSlot = `$${params.length}`;
    priorCols = `, COUNT(*) FILTER (WHERE o.ship_date <= ${priorSlot}::date)::int AS prior_orders,
             MAX(o.ship_date) FILTER (WHERE o.ship_date <= ${priorSlot}::date) AS prior_last`;
    priorSelect = `
       UNION ALL
       SELECT partner, 'prior' AS side, ${trackedTypeCase("prior_orders", "prior_last", priorSlot)} AS type, COUNT(*)::int AS count
       FROM rolled
       WHERE ${trackedTypeCase("prior_orders", "prior_last", priorSlot)} IS NOT NULL
       GROUP BY 1, 3`;
  }
  const currentCase = trackedTypeCase("current_orders", "current_last", asOfSlot);
  const rows = asRows(
    await sql.query(
      `WITH rolled AS (
         SELECT COALESCE(NULLIF(btrim(o.partner), ''), 'unassigned') AS partner,
                a.id,
                COUNT(*) FILTER (WHERE o.ship_date <= ${asOfSlot}::date)::int AS current_orders,
                MAX(o.ship_date) FILTER (WHERE o.ship_date <= ${asOfSlot}::date) AS current_last
                ${priorCols}
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${where}
         GROUP BY 1, a.id
       )
       SELECT partner, 'current' AS side, ${currentCase} AS type, COUNT(*)::int AS count
       FROM rolled
       WHERE ${currentCase} IS NOT NULL
       GROUP BY 1, 3
       ${priorSelect}`,
      params,
    ),
  );
  const grouped = new Map<string, { current: { type: string; count: number }[]; prior: { type: string; count: number }[] }>();
  for (const row of rows) {
    const slug = text(row.partner);
    const bucket = grouped.get(slug) ?? { current: [], prior: [] };
    const item = { type: text(row.type), count: num(row.count) };
    if (!item.type) continue;
    if (text(row.side) === "prior") bucket.prior.push(item);
    else bucket.current.push(item);
    grouped.set(slug, bucket);
  }
  const result = new Map<string, HealthTypeRow[]>();
  for (const [slug, bucket] of grouped) {
    result.set(slug, mergeHealthTypes([], bucket.current, priorAsOf ? bucket.prior : null));
  }
  return result;
}

function emptyPartnerTypes(withPrior: boolean): HealthTypeRow[] {
  return mergeHealthTypes([], [], withPrior ? [] : null);
}

async function skuCuts(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
) {
  const params: unknown[] = [organizationId];
  const where = scope(region, partner, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const rows = asRows(
    await sql.query(
      `SELECT
         COALESCE(NULLIF(btrim(l.sku), ''), 'No SKU') AS sku,
         COALESCE(l.product_type, '') AS title,
         SUM(COALESCE(l.revenue, 0)) AS revenue,
         COUNT(DISTINCT o.account_id) FILTER (WHERE o.account_id IS NOT NULL)::int AS pods
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${where}
         AND ${current}
       GROUP BY 1, 2`,
      params,
    ),
  );
  const bySku = new Map<string, { sku: string; revenue: number; pods: number; title: string }>();
  for (const row of rows) {
    const sku = text(row.sku);
    const currentSku = bySku.get(sku) ?? { sku, revenue: 0, pods: 0, title: text(row.title) };
    currentSku.revenue += num(row.revenue);
    currentSku.pods += num(row.pods);
    if (!currentSku.title && text(row.title)) currentSku.title = text(row.title);
    bySku.set(sku, currentSku);
  }
  const skus = [...bySku.values()].sort((a, b) => b.revenue - a.revenue || a.sku.localeCompare(b.sku));
  const families = new Map<ProductFamily, number>(productFamilies.map((family) => [family, 0]));
  for (const sku of skus) {
    const family = productFamily(sku.sku === "No SKU" ? null : sku.sku, sku.title);
    families.set(family, (families.get(family) ?? 0) + sku.revenue);
  }
  return {
    skus: skus.map((sku) => ({ sku: sku.sku, revenue: sku.revenue, pods: sku.pods })),
    families: [...families.entries()].map(([family, revenue]) => ({ family, revenue })),
  };
}

async function industryTotals(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
) {
  const params: unknown[] = [organizationId];
  const where = scope(region, partner, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT
         ${resolvedIndustrySql()} AS industry,
         COUNT(DISTINCT o.account_id)::int AS accounts,
         COALESCE(SUM(o.revenue), 0) AS revenue
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND ${where}
         AND ${current}
       GROUP BY 1`,
      params,
    ),
  );
  const total = rows.reduce((sum, row) => sum + num(row.revenue), 0);
  return rows
    .map((row) => ({
      type: text(row.industry).trim() || "Needs a type",
      accounts: num(row.accounts),
      revenue: num(row.revenue),
      share: total > 0 ? num(row.revenue) / total : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

async function syncTimes(sql: Sql, organizationId: string) {
  const rows = asRows(
    await sql.query(
      `SELECT c.partner, MAX(r.finished_at) AS finished_at
       FROM sync_runs r
       JOIN source_connections c ON c.id = r.connection_id
       WHERE c.organization_id = $1
         AND r.status = 'ok'
         AND c.source IN ('dsd', 'encompass')
       GROUP BY c.partner`,
      [organizationId],
    ),
  );
  return new Map(rows.map((row) => [text(row.partner), stamp(row.finished_at)]));
}

async function seenPartners(sql: Sql, organizationId: string) {
  const rows = asRows(
    await sql.query(
      `SELECT DISTINCT partner
       FROM orders
       WHERE organization_id = $1
         AND source IN ('dsd', 'encompass')
         AND direction = 'through'
         AND btrim(partner) <> ''`,
      [organizationId],
    ),
  );
  return rows.map((row) => text(row.partner));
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

function stamp(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) return value;
  return null;
}
