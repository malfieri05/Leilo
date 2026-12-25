import { dataGeneration } from "@/lib/data-generation";
import { loadChannelPods, type ChannelPods } from "@/lib/sources/channel-pods";
import { cacheLife, cacheTag } from "next/cache";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedIndustrySql } from "@/lib/sources/direct-model";
import { hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import { dateWindow as between } from "@/lib/sources/distributor-through-queries";
import { accountRollupKeySql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { shipStateRegionSql } from "@/lib/sources/landed-state";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";
import {
  addDays,
  productFamilies,
  productFamily,
  type ProductFamily,
  type RegionKey,
  type ResolvedPeriod,
} from "@/lib/sources/sales-overview-model";
import {
  accountsTrendBuckets,
  channelCustomerTypeTrend,
  channelOrderingHealth,
  industryRevenueTrend,
  topAccountLeaders,
  topAccounts,
  revenueTrendBuckets,
  type HealthSnapshot,
  type RetailerPresenceTrend,
  type TopAccountRow,
} from "@/lib/sources/channel-trends";
import type { TrendPoint, TrendSeries } from "@/lib/sources/trend-buckets";
import { leaderTotals, withLeaderRunRates, withShares } from "@/lib/sources/leader-shares";

export type DirectOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      revenue: number;
      priorRevenue: number | null;
      pods: ChannelPods;
      skus: { sku: string; productName: string; revenue: number; pods: number }[];
      revenueTrend: TrendPoint[];
      accountsTrend: RetailerPresenceTrend;
      industryTrend: TrendSeries[];
      topAccounts: TopAccountRow[];
      accountLeaders: TopAccountRow[];
      health: HealthSnapshot;
      customerTypes: TrendSeries[];
      families: { family: ProductFamily; revenue: number }[];
      industry: { type: string; accounts: number; revenue: number; share: number }[];
      active30: number;
      active60: number;
      active90: number;
      account30: number;
      account60: number;
      account90: number;
      hubspotSyncedAt: string | null;
    };

type DirectReady = Extract<DirectOverview, { state: "ready" }>;

export type DirectHero = Pick<
  DirectReady,
  | "revenue"
  | "priorRevenue"
  | "pods"
  | "revenueTrend"
  | "health"
  | "active30"
  | "active60"
  | "active90"
  | "account30"
  | "account60"
  | "account90"
  | "hubspotSyncedAt"
>;

export type DirectRest = Pick<
  DirectReady,
  | "skus"
  | "pods"
  | "families"
  | "industry"
  | "revenueTrend"
  | "accountsTrend"
  | "industryTrend"
  | "topAccounts"
  | "accountLeaders"
  | "customerTypes"
>;

export type DirectBand<T> = { state: "no-database" } | { state: "error"; message: string } | ({ state: "ready" } & T);

export async function loadDirectOverview(
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
): Promise<DirectOverview> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const [hero, rest] = await Promise.all([
      cachedDirectHero(region, period, today),
      cachedDirectRest(region, period, today),
    ]);
    return { state: "ready", ...hero, ...rest };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

export function loadDirectHero(region: RegionKey, period: ResolvedPeriod, today: string) {
  return directBand(() => cachedDirectHero(region, period, today));
}

export function loadDirectRest(region: RegionKey, period: ResolvedPeriod, today: string) {
  return directBand(() => cachedDirectRest(region, period, today));
}

function directBand<T>(load: () => Promise<T>): Promise<DirectBand<T>> {
  if (!hasDatabase() || !getSql()) return Promise.resolve({ state: "no-database" });
  return load()
    .then((data) => ({ state: "ready" as const, ...data }))
    .catch((error: unknown) => ({ state: "error" as const, message: publicError(error) }));
}

async function directDb() {
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  return { sql, organizationId };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedDirectHero(region: RegionKey, period: ResolvedPeriod, today: string): Promise<DirectHero> {
  return dataGeneration().then((generation) => cachedDirectHeroFor(generation, region, period, today));
}

async function cachedDirectHeroFor(generation: number, region: RegionKey, period: ResolvedPeriod, today: string): Promise<DirectHero> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await directDb();
  const trendScope = directScope(organizationId, region);
  const [pods, sales, activity, syncs, revenueTrend, health] = await Promise.all([
    loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "direct", partner: null }),
    salesTotals(sql, organizationId, region, period),
    activityWindows(sql, organizationId, region, today),
    syncTimes(sql, organizationId),
    revenueTrendBuckets(sql, trendScope, period, today),
    channelOrderingHealth(sql, trendScope, period, today, region, "Direct"),
  ]);
  return {
    revenue: sales.revenue,
    priorRevenue: period.compareFrom ? sales.priorRevenue : null,
    pods,
    revenueTrend,
    health,
    active30: activity.d30,
    active60: activity.d60,
    active90: activity.d90,
    account30: activity.a30,
    account60: activity.a60,
    account90: activity.a90,
    hubspotSyncedAt: syncs.hubspot,
  };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedDirectRest(region: RegionKey, period: ResolvedPeriod, today: string): Promise<DirectRest> {
  return dataGeneration().then((generation) => cachedDirectRestFor(generation, region, period, today));
}

async function cachedDirectRestFor(generation: number, region: RegionKey, period: ResolvedPeriod, today: string): Promise<DirectRest> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await directDb();
  const trendScope = directScope(organizationId, region);
  const skuNames = loadSkuDisplayMap(sql, organizationId);
  const podsLoad = loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "direct", partner: null });
  const totalsLoad = leaderTotals(sql, organizationId, region, period, today);
  const [cuts, industry, revenueTrend, accountsTrend, industryTrend, leaders, accountLeaders, customerTypes] =
    await Promise.all([
    skuNames.then((names) => skuCuts(sql, organizationId, region, period, names)),
    industryTotals(sql, organizationId, region, period),
    revenueTrendBuckets(sql, trendScope, period, today),
    accountsTrendBuckets(sql, trendScope, period, today),
    industryRevenueTrend(sql, trendScope, period, today),
    topAccounts(sql, trendScope, period, today),
    topAccountLeaders(sql, trendScope, period, today),
    channelCustomerTypeTrend(sql, organizationId, region, "Direct", period, today),
  ]);
  return {
    skus: cuts.skus,
    pods: await podsLoad,
    families: cuts.families,
    industry,
    revenueTrend,
    accountsTrend,
    industryTrend,
    topAccounts: withShares(leaders, "direct", await totalsLoad),
    accountLeaders: await withLeaderRunRates(sql, organizationId, region, "direct", period, today, withShares(accountLeaders, "direct", await totalsLoad)),
    customerTypes,
  };
}

function scope(region: RegionKey, params: unknown[]) {
  return `o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(region, params)}`;
}

function directScope(organizationId: string, region: RegionKey) {
  const params: unknown[] = [organizationId];
  const whereSql = scope(region, params);
  return { params, whereSql };
}

async function salesTotals(sql: Sql, organizationId: string, region: RegionKey, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const where = scope(region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const prior = between("o.ship_date", period.compareFrom, period.compareTo, params);
  const money = first(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT
         COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${prior}), 0) AS prior_revenue
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND ${where}`,
      params,
    ),
  );
  return {
    revenue: num(money.revenue),
    priorRevenue: num(money.prior_revenue),
  };
}

async function skuCuts(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  skuNames: Awaited<ReturnType<typeof loadSkuDisplayMap>>,
) {
  const params: unknown[] = [organizationId];
  const where = scope(region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT
         COALESCE(NULLIF(btrim(l.sku), ''), 'No SKU') AS sku,
         COALESCE(l.product_type, '') AS title,
         SUM(COALESCE(l.revenue, 0)) AS revenue,
         COUNT(DISTINCT o.account_id) FILTER (WHERE o.account_id IS NOT NULL)::int AS pods
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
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
    const label = resolveSkuDisplayName(sku.sku, sku.title, skuNames);
    const family = productFamily(sku.sku === "No SKU" ? null : sku.sku, label);
    families.set(family, (families.get(family) ?? 0) + sku.revenue);
  }
  return {
    skus: skus.map((sku) => ({
      sku: sku.sku,
      productName: resolveSkuDisplayName(sku.sku, sku.title, skuNames),
      revenue: sku.revenue,
      pods: sku.pods,
    })),
    families: [...families.entries()].map(([family, revenue]) => ({ family, revenue })),
  };
}

async function industryTotals(sql: Sql, organizationId: string, region: RegionKey, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const where = scope(region, params);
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
    .sort((a, b) => {
      if (a.type === "Needs a type") return 1;
      if (b.type === "Needs a type") return -1;
      return b.revenue - a.revenue;
    });
}

async function activityWindows(sql: Sql, organizationId: string, region: RegionKey, today: string) {
  const params: unknown[] = [
    organizationId,
    addDays(today, -30),
    addDays(today, -60),
    addDays(today, -90),
  ];
  const where = scope(region, params);
  const row = first(
    await sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()}
       SELECT
         COUNT(DISTINCT o.account_id) FILTER (WHERE o.ship_date >= $2::date)::int AS d30,
         COUNT(DISTINCT o.account_id) FILTER (WHERE o.ship_date >= $3::date)::int AS d60,
         COUNT(DISTINCT o.account_id) FILTER (WHERE o.ship_date >= $4::date)::int AS d90,
         COUNT(DISTINCT ${accountRollupKeySql("a")}) FILTER (WHERE o.ship_date >= $2::date AND o.account_id IS NOT NULL)::int AS a30,
         COUNT(DISTINCT ${accountRollupKeySql("a")}) FILTER (WHERE o.ship_date >= $3::date AND o.account_id IS NOT NULL)::int AS a60,
         COUNT(DISTINCT ${accountRollupKeySql("a")}) FILTER (WHERE o.ship_date >= $4::date AND o.account_id IS NOT NULL)::int AS a90
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND ${where}`,
      params,
    ),
  );
  return {
    d30: num(row.d30),
    d60: num(row.d60),
    d90: num(row.d90),
    a30: num(row.a30),
    a60: num(row.a60),
    a90: num(row.a90),
  };
}

async function syncTimes(sql: Sql, organizationId: string) {
  const rows = asRows(
    await sql.query(
      `SELECT c.source, MAX(r.finished_at) AS finished_at
       FROM sync_runs r
       JOIN source_connections c ON c.id = r.connection_id
       WHERE c.organization_id = $1
         AND r.status = 'ok'
         AND c.source = 'hubspot'
       GROUP BY c.source`,
      [organizationId],
    ),
  );
  const hubspot = rows.find((row) => text(row.source) === "hubspot");
  return { hubspot: stamp(hubspot?.finished_at) };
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
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && value) return value.slice(0, 10);
  return null;
}

