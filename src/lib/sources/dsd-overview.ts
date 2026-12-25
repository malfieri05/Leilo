import { dataGeneration } from "@/lib/data-generation";
import { loadChannelPods, type ChannelPods } from "@/lib/sources/channel-pods";
import { cacheLife, cacheTag } from "next/cache";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { utcToday } from "@/lib/sources/utc-today";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedIndustrySql } from "@/lib/sources/direct-model";
import { distributorFlowForChannel, type DistributorFlowRow } from "@/lib/sources/sales-to-through";
import { dsdThroughPredicate, partnerFilterSql } from "@/lib/sources/dsd-model";
import { DSD_PARTNERS, partnerLabel } from "@/lib/sources/dsd/partners";
import { salesToPartnerIdentity } from "@/lib/sources/dsd-sales-to";
import {
  productFamilies,
  productFamily,
  type ProductFamily,
  type RegionKey,
  type ResolvedPeriod,
} from "@/lib/sources/sales-overview-model";
import { accountRollupKeySql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import {
  accountRegionSql,
  accountsTrendBuckets,
  channelCustomerTypeTrend,
  channelOrderingHealth,
  topAccountLeaders,
  topAccounts,
  type HealthSnapshot,
  type RetailerPresenceTrend,
  type TopAccountRow,
} from "@/lib/sources/channel-trends";
import { enumerateBuckets } from "@/lib/sources/sales-overview-trends";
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
import { dateWindow as between } from "@/lib/sources/distributor-through-queries";
import { storeRegionSql } from "@/lib/sources/landed-state";
import { invoiceChannelRevenue, invoiceChannelWhere } from "@/lib/sources/invoice-channel";
import { leaderTotals, withLeaderRunRates, withShares } from "@/lib/sources/leader-shares";

export type DsdOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      revenue: number;
      priorRevenue: number | null;
      throughRevenue: number;
      throughPriorRevenue: number | null;
      locations: number;
      accounts: number;
      skusCarried: number;
      pods: ChannelPods;
      revenueTrend: TrendPoint[];
      accountsTrend: RetailerPresenceTrend;
      salesToTrend: TrendPoint[];
      salesToByPartner: TrendSeries[];
      skus: { sku: string; revenue: number; pods: number }[];
      families: { family: ProductFamily; revenue: number }[];
      industry: { type: string; accounts: number; revenue: number; share: number }[];
      topRetailers: TopAccountRow[];
      accountLeaders: TopAccountRow[];
      health: HealthSnapshot;
      customerTypes: TrendSeries[];
      knownPartners: { slug: string; label: string }[];
      distributorFlow: DistributorFlowRow;
    };

type DsdReady = Extract<DsdOverview, { state: "ready" }>;

export type DsdHero = Pick<
  DsdReady,
  | "revenue"
  | "priorRevenue"
  | "throughRevenue"
  | "throughPriorRevenue"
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
  | "pods"
  | "revenueTrend"
  | "accountsTrend"
  | "salesToTrend"
  | "salesToByPartner"
  | "skus"
  | "families"
  | "industry"
  | "topRetailers"
  | "accountLeaders"
  | "customerTypes"
>;

export type DsdBand<T> = { state: "no-database" } | { state: "error"; message: string } | ({ state: "ready" } & T);

export async function loadDsdOverview(
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
): Promise<DsdOverview> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const today = await utcToday();
    const [hero, rest] = await Promise.all([
      cachedDsdHero(region, period, partner, today),
      cachedDsdRest(region, period, partner, today),
    ]);
    return { state: "ready", ...hero, ...rest };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

export function loadDsdHero(region: RegionKey, period: ResolvedPeriod, partner: string | null, utcDay?: string) {
  return dsdBand(async () => cachedDsdHero(region, period, partner, utcDay ?? (await utcToday())));
}

export function loadDsdRest(region: RegionKey, period: ResolvedPeriod, partner: string | null, utcDay?: string) {
  return dsdBand(async () => cachedDsdRest(region, period, partner, utcDay ?? (await utcToday())));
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

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedDsdHero(region: RegionKey, period: ResolvedPeriod, partner: string | null, today: string): Promise<DsdHero> {
  return dataGeneration().then((generation) => cachedDsdHeroFor(generation, region, period, partner, today));
}

async function cachedDsdHeroFor(generation: number, region: RegionKey, period: ResolvedPeriod, partner: string | null, today: string): Promise<DsdHero> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await dsdDb();
  const scope = dsdScope(organizationId, region, partner);
  const [pods, sales, salesTo, seen, distributorFlow, revenueTrend, health] = await Promise.all([
    loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "dsd", partner: partner }),
    salesTotals(sql, organizationId, region, period, partner),
    invoiceChannelRevenue(sql, organizationId, "DSD", region, period),
    seenPartners(sql, organizationId),
    distributorFlowForChannel(sql, organizationId, "DSD", region, period),
    revenueTrendBuckets(sql, organizationId, region, period, partner, today, "to"),
    channelOrderingHealth(sql, scope, period, today, region, "DSD"),
  ]);
  return {
    revenue: salesTo.revenue,
    priorRevenue: period.compareFrom ? salesTo.priorRevenue : null,
    throughRevenue: sales.revenue,
    throughPriorRevenue: period.compareFrom ? sales.priorRevenue : null,
    locations: sales.locations,
    accounts: sales.accounts,
    skusCarried: sales.skus,
    pods,
    revenueTrend,
    health,
    knownPartners: knownPartnerList(seen),
    distributorFlow,
  };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedDsdRest(region: RegionKey, period: ResolvedPeriod, partner: string | null, today: string): Promise<DsdRest> {
  return dataGeneration().then((generation) => cachedDsdRestFor(generation, region, period, partner, today));
}

async function cachedDsdRestFor(generation: number, region: RegionKey, period: ResolvedPeriod, partner: string | null, today: string): Promise<DsdRest> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await dsdDb();
  const leadersScope = dsdScope(organizationId, region, partner);
  const accountsParams: unknown[] = [organizationId];
  const accountsScope = {
    params: accountsParams,
    whereSql: scope(region, partner, accountsParams),
  };
  const podsLoad = loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "dsd", partner: partner });
  const totalsLoad = leaderTotals(sql, organizationId, region, period, today);
  const [cuts, industry, revenueTrend, accountsTrend, leaders, accountLeaders, customerTypes, salesTo] =
    await Promise.all([
    skuCuts(sql, organizationId, region, period, partner),
    industryTotals(sql, organizationId, region, period, partner),
    revenueTrendBuckets(sql, organizationId, region, period, partner, today),
    accountsTrendBuckets(sql, accountsScope, period, today),
    topAccounts(sql, leadersScope, period, today),
    topAccountLeaders(sql, leadersScope, period, today),
    channelCustomerTypeTrend(sql, organizationId, region, "DSD", period, today),
    salesToTrends(sql, organizationId, region, period, partner, today),
  ]);
  return {
    revenueTrend,
    accountsTrend,
    salesToTrend: salesTo.total,
    salesToByPartner: salesTo.byPartner,
    skus: cuts.skus,
    pods: await podsLoad,
    families: cuts.families,
    industry,
    topRetailers: withShares(leaders, "dsd", await totalsLoad),
    accountLeaders: await withLeaderRunRates(sql, organizationId, region, "dsd", period, today, withShares(accountLeaders, "dsd", await totalsLoad)),
    customerTypes,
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
  const money = first(
    await sql.query(
      `WITH ${accountRootsCte()}
       SELECT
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
  );
  const cutParams: unknown[] = [organizationId];
  const cutWhere = scope(region, partner, cutParams);
  const cutCurrent = between("o.ship_date", period.from, period.to, cutParams);
  const cuts = first(
    await sql.query(
      `SELECT
         COUNT(DISTINCT l.sku) FILTER (WHERE l.sku IS NOT NULL AND btrim(l.sku) <> '')::int AS skus
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${cutWhere}
         AND ${cutCurrent}`,
      cutParams,
    ),
  );
  return {
    revenue: num(money.revenue),
    priorRevenue: num(money.prior_revenue),
    locations: num(money.locations),
    accounts: num(money.accounts),
    skus: num(cuts.skus),
  };
}

async function revenueTrendBuckets(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
  today: string,
  mode: "through" | "to" = "through",
) {
  const params: unknown[] = [organizationId];
  const where =
    mode === "to" ? invoiceChannelWhere("DSD", region, params) : scope(region, partner, params);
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

function dsdTrendPoints(
  rows: Record<string, unknown>[],
  valueKey: string,
  grain: TrendGrain,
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

async function salesToTrends(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  partner: string | null,
  today: string,
) {
  const params: unknown[] = [organizationId];
  const where = invoiceChannelWhere("DSD", region, params);
  const grain = trendGrain(period);
  const fetchFrom = period.from ? priorYearFetchFrom(period.from, grain) : period.from;
  const current = between("o.ship_date", fetchFrom, period.to, params);
  const clip = appendPriorOpenClip(params, "o.ship_date", grain, period.to ?? today);
  const rows = asRows(
    await sql.query(
      `SELECT date_trunc('${grain}', o.ship_date::timestamp)::date AS bucket,
              COALESCE(NULLIF(btrim(a.name), ''), 'Unassigned') AS company,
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
  const kept = rows.filter((row) => !partner || salesToPartnerIdentity(text(row.company)).id === partner);
  const total = dsdTrendPoints(kept, "revenue", grain, period, through);
  const byPartner = new Map<string, { label: string; rows: Record<string, unknown>[] }>();
  for (const row of kept) {
    const identity = salesToPartnerIdentity(text(row.company));
    const bucket = byPartner.get(identity.id) ?? { label: identity.label, rows: [] };
    bucket.rows.push(row);
    byPartner.set(identity.id, bucket);
  }
  const spine =
    period.from && period.to
      ? enumerateBuckets(period.from, period.to, grain)
      : [...new Set(kept.map((row) => bucketStamp(row.bucket)).filter((bucket): bucket is string => Boolean(bucket)))].sort();
  const byPartnerSeries = [...byPartner.entries()]
    .map(([id, item]) => ({
      id,
      label: item.label,
      points: dsdTrendPoints(item.rows, "revenue", grain, period, through),
      periodRevenue: item.rows.reduce((sum, row) => {
        const bucket = bucketStamp(row.bucket);
        return bucket && spine.includes(bucket) ? sum + num(row.revenue) : sum;
      }, 0),
    }))
    .filter((item) => item.periodRevenue > 0)
    .sort((a, b) => b.periodRevenue - a.periodRevenue || a.label.localeCompare(b.label))
    .map(({ id, label, points }) => ({ id, label, points }));
  return { total, byPartner: byPartnerSeries };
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

