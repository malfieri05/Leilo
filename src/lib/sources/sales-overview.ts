import { dataGeneration, withGeneration } from "@/lib/data-generation";
import { runRateWindow } from "@/lib/run-rate";
import { runRateCtes, selfPaidSql } from "@/lib/run-rate-sql";
import { loadChannelPods, podCountColumnsSql, podCountCteSql, type ChannelPods } from "@/lib/sources/channel-pods";
import { cacheLife, cacheTag } from "next/cache";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import {
  distributorIndustryPredicate,
  hubspotIndustryCte,
  hubspotIndustryJoin,
  isDirectDistributorIndustry,
  resolvedCustomerSql,
  resolvedIndustrySql,
} from "@/lib/sources/direct-model";
import { directRegionSql, overviewLandedSql, shipStateRegionSql } from "@/lib/sources/landed-state";
import { packJson, unpackJson } from "@/lib/packed-json";
import { accountEnrichmentStats, hubspotCompanyUrl } from "@/lib/sources/accounts";
import {
  ACTIVE_DISTRIBUTOR_INDUSTRIES,
  lookupAccountStatus,
  requireAccountStatusLookup,
  retailerRevenueOrderSql,
  type AccountStatusLookup,
} from "@/lib/sources/account-status";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import {
  accountDetailsBreakout,
  defaultRetentionYear,
  reorderCurveRows,
  retentionChannel,
  retentionYearOptions,
  type AccountDetailAccount,
  type ReorderAccount,
  type ReorderRow,
  type RetentionBreakout,
  type RetentionChannel,
} from "@/lib/sources/cohort-retention";
import { accountRollupKeySql, accountRootJoinSql, accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import {
  HUBSPOT_ORDER_SOURCE,
  hubspotOverviewChannelSql,
  hubspotSalesToChannelSql,
  hubspotOverviewToSql,
  hubspotRetailerPaidSql,
} from "@/lib/sources/hubspot-sales-segment";
import { healthSnapshot, type HealthSnapshot, type TopAccountRow } from "@/lib/sources/channel-trends";
import { allChannelLeaders } from "@/lib/sources/leader-shares";
import { loadOverviewChannelSparkline, loadSalesTrends } from "@/lib/sources/sales-overview-trends";
import type { SalesTrends, TrendPoint } from "@/lib/sources/trend-buckets";
import {
  addDays,
  cityFromAccountAddress,
  type ProductFamily,
  type RegionKey,
  type ResolvedPeriod,
  type SalesQuery,
  type TierAccount,
  type TierSummary,
  tierSummary,
} from "@/lib/sources/sales-overview-model";

import {
  buildMethods,
  foldLines,
  industryMonthlyPerLocation,
  mergeIndustry,
  unclassifiedInPeriod,
  unclassifiedPriorRevenue,
  unclassifiedRevenueInPeriod,
  accountName,
  type IndustryMonthlyRow,
} from "@/lib/sources/sales-overview-shape";


/** Kehe and UNFI ship to a warehouse. That account is not a retailer door. */
const NOT_DISTRIBUTOR_ACCOUNT = `AND a.name !~* '\\m(kehe|unfi|rep[[:space:]]*rally)\\M'`;
const NOT_DISTRIBUTOR_INDUSTRY = `AND NOT (${distributorIndustryPredicate()})`;
const NAME_LIMIT = 200;

export type MethodStatus = "ready" | "none-landed" | "none-in-period" | "none-in-view" | "not-in-region";

export type MethodCard = {
  label: "Direct" | "DSD" | "KEHE" | "UNFI";
  revenue: number;
  orders: number;
  priorRevenue: number | null;
  share: number | null;
  status: MethodStatus;
};

export type AccountName = { id: string; name: string; accountStatus?: string | null };

export type AccountDetailRetailer = {
  id: string;
  name: string;
  hubspotUrl: string | null;
  industryType: string;
  channel: RetentionChannel;
  owner: string | null;
  revenue: number;
  share: number;
  locations: number;
};

/** @deprecated Prefer AccountDetailRetailer */
export type WinBackRetailer = AccountDetailRetailer;

export type RetentionSections = {
  periodRevenue: number;
  locationCount: number;
  breakout: RetentionBreakout[];
  reorderYears: { year: number; rows: ReorderRow[] }[];
  defaultYear: number;
};

export type SalesOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      total: number;
      priorTotal: number | null;
      methods: MethodCard[];
      distributorNote: string | null;
      unclassifiedOrders: number;
      unclassifiedRevenue: number;
      unfulfilledRevenue: number;
      skus: { sku: string; revenue: number }[];
      families: { family: ProductFamily; revenue: number }[];
      lineRevenue: number;
      health: HealthSnapshot;
      retention: RetentionSections;
      trends: SalesTrends;
      cohort: { total: number; names: AccountName[] } | null;
      tiers: TierSummary;
      listVersion: string;
      industry: IndustryRow[];
      industryMonthly: IndustryMonthlyRow[];
      enrichment: {
        shopifyAccounts: number;
        hubspotMatched: number;
        withIndustry: number;
        needsType: number;
      } | null;
      pods: ChannelPods;
    };

export type IndustryRow = {
  type: string;
  accounts: number;
  revenue: number;
  share: number;
  blankNames: AccountName[];
  blankTotal: number;
};

type SqlRow = Record<string, unknown>;

export type SalesOverviewHero = {
  total: number;
  priorTotal: number | null;
  methods: MethodCard[];
  distributorNote: string | null;
  unclassifiedOrders: number;
  unclassifiedRevenue: number;
  unfulfilledRevenue: number;
  health: HealthSnapshot;
  enrichment: Extract<SalesOverview, { state: "ready" }>["enrichment"];
  sparkline: TrendPoint[];
  /** Can, Kava powder, Kava extract and Kava flakes PODs across ordering LOCATIONS in the period and region (Direct and retail through). */
  pods: ChannelPods;
};

export type SalesOverviewTrendsBand = {
  trends: SalesTrends;
  skus: { sku: string; revenue: number }[];
  families: { family: ProductFamily; revenue: number }[];
  lineRevenue: number;
  orderTotal: number;
  industry: IndustryRow[];
  industryMonthly: IndustryMonthlyRow[];
};

export type SalesOverviewBelow = {
  retention: RetentionSections;
  cohort: { total: number; names: AccountName[] } | null;
  tiers: TierSummary;
  /** Top accounts across every channel, with % of total and % of the main channel's revenue. */
  leaders?: { locations: TopAccountRow[]; accounts: TopAccountRow[] };
  /** When these numbers were computed. Lists opened on the page reload when it changes. */
  listVersion: string;
};

export type OverviewGrain = "location" | "account";

export type OverviewListPeriod = { from: string | null; to: string | null };

export type SalesOverviewBand<T> =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | ({ state: "ready" } & T);

export async function loadSalesOverview(
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesOverview> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const [hero, trends, below] = await Promise.all([
      cachedOverviewHero(cacheQuery(query), period, today),
      cachedOverviewTrends(cacheQuery(query), period, today),
      cachedOverviewBelow(cacheQuery(query, query.cohort), period, today),
    ]);
    return { state: "ready", ...hero, ...trends, ...below };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** HubSpot Active Distributor counts for the Sales Overview hero, shared and keyed by data version. */
function cachedActiveDistributors() {
  return dataGeneration().then((generation) => cachedActiveDistributorsFor(generation));
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the version only keys the saved result
async function cachedActiveDistributorsFor(generation: number) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await salesDb();
  return hubspotActiveDistributorBreakdown(sql, organizationId);
}

/** Same unclassified and missing-industry counts the Sales Overview hero already uses. Shared, keyed by data version. */
export async function loadSalesDataGaps(query: SalesQuery, period: ResolvedPeriod) {
  if (!hasDatabase() || !getSql()) return null;
  try {
    return await cachedSalesDataGaps(cacheQuery(query), period);
  } catch {
    return null;
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedSalesDataGaps(query: SalesQuery, period: ResolvedPeriod) {
  return dataGeneration().then((generation) => cachedSalesDataGapsFor(generation, query, period));
}

async function cachedSalesDataGapsFor(generation: number, query: SalesQuery, period: ResolvedPeriod) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await salesDb();
  const [methodRows, enrichment] = await Promise.all([
    methodTotals(sql, organizationId, query, period),
    accountEnrichmentStats(sql, organizationId),
  ]);
  return {
    unclassifiedOrders: unclassifiedInPeriod(methodRows, period),
    unclassifiedRevenue: unclassifiedRevenueInPeriod(methodRows, period),
    needsType: enrichment.state === "ready" ? enrichment.needsType : 0,
  };
}

export function loadSalesOverviewHero(query: SalesQuery, period: ResolvedPeriod, today: string) {
  return salesBand(async () => {
    // CRM Active Distributor counts do not depend on the filters, so one shared copy serves every view.
    const [hero, activeDistributors] = await Promise.all([
      cachedOverviewHero(cacheQuery(query), period, today),
      cachedActiveDistributors(),
    ]);
    const types = hero.health.types.map((row) =>
      /active\s*distributor/i.test(row.type) ? { ...row, count: activeDistributors.total } : row,
    );
    if (!types.some((row) => /active\s*distributor/i.test(row.type))) {
      types.push({ type: "Active Distributor", count: activeDistributors.total, priorCount: null });
    }
    return {
      ...hero,
      health: { ...hero.health, types, activeDistributors },
    };
  });
}

export function loadSalesOverviewTrends(query: SalesQuery, period: ResolvedPeriod, today: string) {
  return salesBand(() => cachedOverviewTrends(cacheQuery(query), period, today));
}

export function loadSalesOverviewBelow(query: SalesQuery, period: ResolvedPeriod, today: string) {
  return salesBand(async () => {
    const [below, leaders] = await Promise.all([
      cachedOverviewBelow(cacheQuery(query, query.cohort), period, today),
      // Top accounts is optional: if it fails, only that section is left out, not the rest of the band.
      cachedOverviewLeaders(query.region, period, today).catch((error: unknown) => {
        console.error("Top accounts could not load", error);
        return undefined;
      }),
    ]);
    return { ...below, leaders };
  });
}

function salesBand<T>(load: () => Promise<T>): Promise<SalesOverviewBand<T>> {
  if (!hasDatabase() || !getSql()) return Promise.resolve({ state: "no-database" });
  return load()
    .then((data) => ({ state: "ready" as const, ...data }))
    .catch((error: unknown) => ({ state: "error" as const, message: publicError(error) }));
}

/** Keeps the parts of the URL that change these numbers, so a tier bookmark, for example, shares the saved result. */
function cacheQuery(query: SalesQuery, cohort: SalesQuery["cohort"] = null): SalesQuery {
  return {
    channel: query.channel,
    region: query.region,
    range: query.range,
    from: query.from,
    to: query.to,
    year: query.year,
    segment: "industry",
    segmentValue: "",
    cohort,
    tier: null,
    partner: null,
  };
}

async function salesDb() {
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  return { sql, organizationId };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedOverviewHero(
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesOverviewHero> {
  return dataGeneration().then((generation) => cachedOverviewHeroFor(generation, query, period, today));
}

async function cachedOverviewHeroFor(
  generation: number,
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesOverviewHero> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await salesDb();
  const [pods, methodRows, everRows, healthRows, enrichment, sparkline, unfulfilledRevenue] = await Promise.all([
    loadChannelPods(sql, organizationId, { region: query.region, from: period.from, to: period.to, channel: "all", partner: null }),
    methodTotals(sql, organizationId, query, period),
    everLanded(sql, organizationId),
    healthTotals(sql, organizationId, query, period, today),
    accountEnrichmentStats(sql, organizationId),
    loadOverviewChannelSparkline(sql, organizationId, query, period, today),
    unfulfilledPeriodRevenue(sql, organizationId, query, period, today),
  ]);
  if (enrichment.state === "error") throw new Error(enrichment.message);
  const methods = buildMethods(methodRows, everRows, query, period);
  const unclassifiedRevenue = unclassifiedRevenueInPeriod(methodRows, period);
  const unclassifiedPrior = unclassifiedPriorRevenue(methodRows, period);
  const total = methods.reduce((sum, method) => sum + method.revenue, 0) + unclassifiedRevenue;
  const priorTotal = period.compareFrom
    ? methods.reduce((sum, method) => sum + (method.priorRevenue ?? 0), 0) + unclassifiedPrior
    : null;
  for (const method of methods) method.share = total > 0 ? method.revenue / total : null;
  return {
    total,
    priorTotal,
    methods,
    distributorNote: null,
    unclassifiedOrders: unclassifiedInPeriod(methodRows, period),
    unclassifiedRevenue,
    unfulfilledRevenue,
    health: healthRows,
    enrichment: enrichment.state === "ready" ? enrichment : null,
    sparkline,
    pods,
  };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedOverviewTrends(
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesOverviewTrendsBand> {
  return dataGeneration().then((generation) => cachedOverviewTrendsFor(generation, query, period, today));
}

async function cachedOverviewTrendsFor(
  generation: number,
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesOverviewTrendsBand> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await salesDb();
  const [skuRows, trends, methodRows, everRows, industryAccounts, industryRevenue, industryMonthly, blank, statusLookup] =
    await Promise.all([
      skuTotals(sql, organizationId, query, period),
      loadSalesTrends(sql, organizationId, query, period, today),
      methodTotals(sql, organizationId, query, period),
      everLanded(sql, organizationId),
      industryAccountCounts(sql, organizationId, query, period),
      industryRevenueTotals(sql, organizationId, query, period),
      industryMonthlyAverages(sql, organizationId, query, period, today),
      blankIndustry(sql, organizationId, query, period),
      requireAccountStatusLookup(sql, organizationId),
    ]);
  const folded = foldLines(skuRows);
  const methods = buildMethods(methodRows, everRows, query, period);
  return {
    trends,
    skus: folded.skus,
    families: folded.families,
    lineRevenue: folded.lineRevenue,
    orderTotal: methods.reduce((sum, method) => sum + method.revenue, 0),
    industry: mergeIndustry(industryAccounts, industryRevenue, blank, statusLookup),
    industryMonthly: industryMonthlyPerLocation(industryMonthly),
  };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedOverviewBelow(
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesOverviewBelow> {
  return dataGeneration().then((generation) => cachedOverviewBelowFor(generation, query, period, today));
}

async function cachedOverviewBelowFor(
  generation: number,
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesOverviewBelow> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await salesDb();
  const list = { from: period.from, to: period.to };
  const [retention, tierAccountRows, tierLocationRows, statusLookup, healthRows] = await Promise.all([
    withGeneration(generation, () => loadRetentionSections(sql, organizationId, query, list, today)),
    // Inside a cached function: pass the version down (a nested read cannot see the caller's version).
    cachedTierRowsFor(generation, query.region, list, today, "account"),
    cachedTierRowsFor(generation, query.region, list, today, "location"),
    query.cohort ? requireAccountStatusLookup(sql, organizationId) : Promise.resolve(null),
    query.cohort ? healthTotals(sql, organizationId, query, period, today) : Promise.resolve(null),
  ]);
  const cohort = query.cohort && healthRows ? await cohortNames(sql, organizationId, query, healthRows) : null;
  const cohortWithStatus = cohort && statusLookup
    ? {
        total: cohort.total,
        names: cohort.names.map((account) => ({
          ...account,
          accountStatus: lookupAccountStatus(statusLookup, account),
        })),
      }
    : null;
  return {
    retention,
    cohort: cohortWithStatus,
    tiers: tierSummary(unpackJson(tierAccountRows), unpackJson(tierLocationRows)),
    listVersion: new Date().toISOString(),
  };
}

/** All Channels Top accounts. Its own cache entry, so a cohort pick on the page does not compute it again. */
/** The All Channels Top accounts lists, for the page export. Empty lists when they cannot load. */
export function loadOverviewLeaders(region: RegionKey, period: ResolvedPeriod, today: string) {
  return cachedOverviewLeaders(region, period, today).catch(() => ({ locations: [], accounts: [] }));
}

function cachedOverviewLeaders(region: RegionKey, period: ResolvedPeriod, today: string) {
  return dataGeneration().then((generation) => cachedOverviewLeadersFor(generation, region, period, today));
}

async function cachedOverviewLeadersFor(generation: number, region: RegionKey, period: ResolvedPeriod, today: string) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await salesDb();
  return allChannelLeaders(sql, organizationId, region, period, today);
}

/** Account details rows for one grain. The page loads them when someone opens the list. */
export async function loadOverviewDetailRows(region: RegionKey, period: OverviewListPeriod, grain: OverviewGrain) {
  return unpackJson(await cachedDetailRows(region, period, grain));
}

/** Tiered Direct rows for both lists. The page loads them when someone opens a band or picks an industry. */
export async function loadOverviewTierRows(region: RegionKey, period: OverviewListPeriod, today: string) {
  const [accounts, locations] = await Promise.all([
    cachedTierRows(region, period, today, "account"),
    cachedTierRows(region, period, today, "location"),
  ]);
  return { accounts: unpackJson(accounts), locations: unpackJson(locations) };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedDetailRows(region: RegionKey, period: OverviewListPeriod, grain: OverviewGrain) {
  return dataGeneration().then((generation) => cachedDetailRowsFor(generation, region, period, grain));
}

async function cachedDetailRowsFor(generation: number, region: RegionKey, period: OverviewListPeriod, grain: OverviewGrain) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await salesDb();
  return packJson(mapAccountDetailRows(await loadAccountDetailGrain(sql, organizationId, region, period, grain)));
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedTierRows(region: RegionKey, period: OverviewListPeriod, today: string, grain: OverviewGrain) {
  return dataGeneration().then((generation) => cachedTierRowsFor(generation, region, period, today, grain));
}

async function cachedTierRowsFor(generation: number, region: RegionKey, period: OverviewListPeriod, today: string, grain: OverviewGrain) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await salesDb();
  const [tierRows, statusLookup] = await Promise.all([
    tierAccounts(sql, organizationId, region, period, today, grain),
    requireAccountStatusLookup(sql, organizationId),
  ]);
  return packJson(
    mapTierRows(tierRows, statusLookup).filter(
      (account) => account.revenue > 0 && !isDirectDistributorIndustry(account.industryType),
    ),
  );
}

/** Overview orders in the period with no fulfill date, or a fulfill date still ahead of today. */
async function unfulfilledPeriodRevenue(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod, today: string) {
  const params: unknown[] = [organizationId];
  const region = shipStateRegionSql(query.region, params);
  const channel = hubspotSalesToChannelSql();
  const current = between("o.ship_date", period.from, period.to, params);
  params.push(today);
  const todaySlot = `$${params.length}`;
  const result = rows(
    await sql.query(
      `SELECT COALESCE(SUM(o.revenue), 0) AS revenue
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.source = 'hubspot'
         AND COALESCE(o.revenue, 0) > 0
         AND ${channel} <> 'Other'
         AND ${current}
         ${region}
         AND o.fulfillment_read
         AND (o.fulfilled_date IS NULL OR o.fulfilled_date > ${todaySlot}::date)`,
      params,
    ),
  );
  return num(result[0]?.revenue);
}

async function methodTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const region = shipStateRegionSql(query.region, params);
  const channel = hubspotSalesToChannelSql();
  const current = between("o.ship_date", period.from, period.to, params);
  const prior = between("o.ship_date", period.compareFrom, period.compareTo, params);
  return rows(
    await sql.query(
      `SELECT
         ${channel} AS ordering_method,
         CASE WHEN ${channel} = 'Direct' THEN 'direct' ELSE 'to' END AS direction,
         false AS exclude_from_direct,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
         COUNT(*) FILTER (WHERE ${current})::int AS orders,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${prior}), 0) AS prior_revenue,
         COUNT(*)::int AS in_view
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.source = 'hubspot'
         AND COALESCE(o.revenue, 0) > 0
         AND ${channel} <> 'Other'
         ${region}
       GROUP BY 1, 2, 3`,
      params,
    ),
  );
}

async function everLanded(sql: Sql, organizationId: string) {
  return rows(
    await sql.query(
      `SELECT ordering_method, COUNT(*)::int AS orders
       FROM orders
       WHERE organization_id = $1
         AND source = $2
         AND revenue > 0
         AND (
           (ordering_method = 'Direct' AND direction = 'direct' AND exclude_from_direct = false)
           OR (ordering_method IN ('KEHE', 'UNFI', 'DSD') AND direction = 'to')
         )
       GROUP BY ordering_method`,
      [organizationId, HUBSPOT_ORDER_SOURCE],
    ),
  );
}

async function skuTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const scope = query.region === "nationwide" ? `AND ${hubspotOverviewToSql("o")}` : overviewLandedSql(query.region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  return rows(
    await sql.query(
      `SELECT
         COALESCE(NULLIF(btrim(l.sku), ''), '') AS sku,
         COALESCE(l.product_type, '') AS title,
         SUM(l.revenue) AS revenue
       FROM order_lines l
       JOIN orders o ON o.id = l.order_id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         ${scope}
         AND ${current}
         AND l.revenue > 0
       GROUP BY 1, 2`,
      params,
    ),
  );
}

async function healthTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod, today: string) {
  const params: unknown[] = [organizationId];
  const region = overviewLandedSql(query.region, params);
  const whereSql = `${retailerRevenueOrderSql()} ${region} ${excludeDistributorAccountSql("a")}`;
  const snapshot = await healthSnapshot(sql, { params, whereSql }, period, today);
  const activeDistributors = await hubspotActiveDistributorBreakdown(sql, organizationId);
  snapshot.activeDistributors = activeDistributors;
  const byType = new Map(snapshot.types.map((row) => [row.type, row]));
  const active = byType.get("Active Distributor");
  if (active) active.count = activeDistributors.total;
  else snapshot.types.push({ type: "Active Distributor", count: activeDistributors.total, priorCount: null });
  const past = byType.get("Past Distributor");
  if (past) past.count = activeDistributors.pastDistributor;
  else if (activeDistributors.pastDistributor > 0) {
    snapshot.types.push({ type: "Past Distributor", count: activeDistributors.pastDistributor, priorCount: null });
  }
  return snapshot;
}

/** HubSpot Active / Past Distributor companies, deduped by name — live CRM pull, not order-scoped. */
async function hubspotActiveDistributorBreakdown(sql: Sql, organizationId: string) {
  const [typeRows, syncRows] = await Promise.all([
    sql.query(
        `WITH ${hubspotIndustryCte()},
         companies AS (
           SELECT DISTINCT ON (lower(btrim(a.name)))
                  COALESCE(NULLIF(btrim(${resolvedCustomerSql()}), ''), '') AS customer_type,
                  COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '') AS industry_type
           FROM accounts a
           ${hubspotIndustryJoin()}
           WHERE a.organization_id = $1
             AND a.source = 'hubspot'
           ORDER BY lower(btrim(a.name)), a.updated_at DESC NULLS LAST
         )
         SELECT customer_type, industry_type, COUNT(*)::int AS count
         FROM companies
         WHERE lower(btrim(customer_type)) IN ('active distributor', 'past distributor')
         GROUP BY 1, 2
         ORDER BY customer_type, count DESC, industry_type`,
        [organizationId],
      ).then(rows),
    sql
      .query(
        `SELECT r.finished_at
         FROM sync_runs r
         JOIN source_connections c ON c.id = r.connection_id
         WHERE c.organization_id = $1
           AND c.source = 'hubspot'
           AND r.status = 'ok'
           AND r.finished_at IS NOT NULL
         ORDER BY r.finished_at DESC
         LIMIT 1`,
        [organizationId],
      )
      .then((result) => rows(result))
      .catch(() => [] as Record<string, unknown>[]),
  ]);
  const activeRows = typeRows.filter((row) => /active\s*distributor/i.test(String(row.customer_type ?? "")));
  const byIndustry = new Map(
    activeRows.map((row) => [String(row.industry_type ?? "").trim(), Number(row.count) || 0]),
  );
  const industries: { industry: string; count: number }[] = ACTIVE_DISTRIBUTOR_INDUSTRIES.map((industry) => ({
    industry,
    count: byIndustry.get(industry) ?? 0,
  }));
  for (const [industry, count] of byIndustry) {
    if (!industry || (ACTIVE_DISTRIBUTOR_INDUSTRIES as readonly string[]).includes(industry)) continue;
    industries.push({ industry, count });
  }
  const total = activeRows.reduce((sum, row) => sum + (Number(row.count) || 0), 0);
  const pastDistributor = typeRows
    .filter((row) => /past\s*distributor/i.test(String(row.customer_type ?? "")))
    .reduce((sum, row) => sum + (Number(row.count) || 0), 0);
  const finished = syncRows[0]?.finished_at;
  const syncedAt =
    finished instanceof Date
      ? finished.toISOString()
      : typeof finished === "string" && finished
        ? finished
        : null;
  return { total, industries, pastDistributor, syncedAt };
}

type TierSource = TierAccount & { industryType: string | null; customerType: string | null };

function mapTierRows(rows: TierSource[], statusLookup: AccountStatusLookup): TierAccount[] {
  return rows.map((account) => ({
    ...account,
    accountStatus: lookupAccountStatus(statusLookup, account),
  }));
}

/** Account rows roll stores to the HubSpot parent. Location rows are the company on the order. */
async function tierAccounts(
  sql: Sql,
  organizationId: string,
  regionKey: RegionKey,
  period: OverviewListPeriod,
  today: string,
  grain: OverviewGrain,
) {
  const params: unknown[] = [organizationId];
  const region = directRegionSql(regionKey, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const yearStart = bind(params, addDays(today, -365));
  const yearEnd = bind(params, today);
  const day90 = bind(params, addDays(today, -90));
  const rolling12 = `o.ship_date >= ${yearStart}::date AND o.ship_date <= ${yearEnd}::date`;
  const rolling90 = `o.ship_date >= ${day90}::date AND o.ship_date <= ${yearEnd}::date`;
  const directOrder = `${hubspotOverviewChannelSql("direct")} AND o.ship_date IS NOT NULL`;
  const rollup = accountRollupKeySql("a");
  const result = rows(
    await sql.query(
      grain === "location"
        ? `WITH ${hubspotIndustryCte()},
       ${podCountCteSql({
         name: "sku_90",
         key: "o.account_id",
         from: "orders o JOIN accounts a ON a.id = o.account_id",
         where: `o.organization_id = $1 AND ${directOrder} AND ${rolling90} ${region} ${NOT_DISTRIBUTOR_ACCOUNT}`,
       })}
       SELECT
         a.id::text AS id,
         a.name,
         NULLIF(btrim(a.address), '') AS address,
         NULLIF(btrim(a.region), '') AS state,
         NULLIF(btrim(${resolvedIndustrySql()}), '') AS industry_type,
         NULLIF(btrim(${resolvedCustomerSql()}), '') AS customer_type,
         1 AS location_count,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${rolling12}), 0) AS revenue_12m,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${rolling90}), 0) AS revenue_90,
         ${podCountColumnsSql("sk", "_90")}
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       LEFT JOIN sku_90 sk ON sk.pod_key = a.id
       WHERE o.organization_id = $1
         AND ${directOrder}
         ${region}
         ${NOT_DISTRIBUTOR_ACCOUNT}
         ${NOT_DISTRIBUTOR_INDUSTRY}
       GROUP BY a.id, a.name, a.address, a.region, 5, 6
       HAVING COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) > 0`
        : `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()},
       ${podCountCteSql({
         name: "sku_90",
         key: rollup,
         from: `orders o JOIN accounts a ON a.id = o.account_id`,
         where: `o.organization_id = $1 AND ${directOrder} AND ${rolling90} ${region} ${NOT_DISTRIBUTOR_ACCOUNT}`,
       })}
       SELECT
         ${rollup} AS id,
         COALESCE(NULLIF(btrim(MAX(parent.name)), ''), NULLIF(btrim(MAX(a.chain_name)), ''), MAX(a.name)) AS name,
         COALESCE(NULLIF(btrim(MAX(parent.industry_type)), ''), NULLIF(btrim(MAX(${resolvedIndustrySql()})), ''), '') AS industry_type,
         COALESCE(NULLIF(btrim(MAX(parent.customer_type)), ''), NULLIF(btrim(MAX(${resolvedCustomerSql()})), ''), '') AS customer_type,
         COUNT(DISTINCT a.id)::int AS location_count,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${rolling12}), 0) AS revenue_12m,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${rolling90}), 0) AS revenue_90,
         ${podCountColumnsSql("sk", "_90")}
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${accountRootJoinSql("a")}
       ${hubspotIndustryJoin()}
       LEFT JOIN sku_90 sk ON sk.pod_key = ${rollup}
       WHERE o.organization_id = $1
         AND ${directOrder}
         ${region}
         ${NOT_DISTRIBUTOR_ACCOUNT}
         ${NOT_DISTRIBUTOR_INDUSTRY}
       GROUP BY ${rollup}
       HAVING COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) > 0`,
      params,
    ),
  );
  return result.map((row) => {
    const address = blank(row.address);
    const id = text(row.id);
    return {
      id: id.startsWith("id:") ? id.slice(3) : id,
      name: text(row.name) || "Unnamed account",
      revenue: num(row.revenue),
      revenue12m: num(row.revenue_12m),
      revenue90d: num(row.revenue_90),
      canPods90: num(row.can_pods_90),
      mixPods90: num(row.mix_pods_90),
      extractPods90: num(row.extract_pods_90),
      flakesPods90: num(row.flakes_pods_90),
      cansUnreported90: row.cans_unreported_90 === true,
      city: grain === "location" ? cityFromAccountAddress(address) : null,
      state: grain === "location" ? blank(row.state) : null,
      industryType: blank(row.industry_type),
      customerType: blank(row.customer_type),
      locationCount: num(row.location_count),
    };
  });
}

/**
 * Retailer-paid industry scope: Direct + KEHE/DSD/UNFI through (not distributor TO invoices).
 * Distributor HubSpot industries are filtered out later in mergeIndustry.
 */
function industryOrderScope(query: SalesQuery, period: ResolvedPeriod, params: unknown[]) {
  const scope =
    query.region === "nationwide"
      ? `AND ${hubspotRetailerPaidSql("o")}`
      : overviewLandedSql(query.region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  return `${scope}
         AND o.ship_date IS NOT NULL
         AND ${current}`;
}

async function industryAccountCounts(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const scope = industryOrderScope(query, period, params);
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '') AS industry, COUNT(DISTINCT a.id)::int AS accounts
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         ${scope}
       GROUP BY 1`,
      params,
    ),
  );
}

async function industryRevenueTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const scope = industryOrderScope(query, period, params);
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '') AS industry, SUM(o.revenue) AS revenue
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         ${scope}
       GROUP BY 1`,
      params,
    ),
  );
}

/**
 * "Monthly revenue by location": per industry, the locations that ordered in the period and the average of their
 * monthly run rates (src/lib/run-rate.ts) as of the period's end or today, across every retailer channel. Locations
 * under 60 days are left out of the average and counted in `too_early`. AOV is unchanged: period revenue ÷ orders.
 */
async function industryMonthlyAverages(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod, today: string) {
  const params: unknown[] = [organizationId];
  const scope = industryOrderScope(query, period, params);
  const ever =
    query.region === "nationwide" ? `AND ${hubspotRetailerPaidSql("o")}` : overviewLandedSql(query.region, params);
  const asOf = period.to && period.to < today ? period.to : today;
  const window = runRateWindow(asOf);
  const slots = { asOf: bind(params, asOf), from: bind(params, window.from), to: bind(params, window.to) };
  const self = selfPaidSql(query.region, params);
  // Run rates come from the shared runRateCtes, so a self-distribution store is the chain's rate ÷ its active stores,
  // as on the location pages.
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       ${accountRootsCte()},
       tree AS (
         SELECT a.id, ${accountRootSql("a")} AS root_id FROM accounts a WHERE a.organization_id = $1 AND a.source = 'hubspot'
       ),
       loc AS (
         SELECT COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '') AS industry,
                a.id,
                SUM(o.revenue) AS revenue,
                COUNT(*)::int AS orders,
                COUNT(DISTINCT date_trunc('month', o.ship_date))::int AS months
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           ${scope}
         GROUP BY 1, a.id
       ),
       paid AS (
         SELECT o.account_id AS loc_id, COALESCE(t.root_id, o.account_id) AS root_id, o.ship_date, o.revenue
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         LEFT JOIN tree t ON t.id = o.account_id
         WHERE o.organization_id = $1
           AND o.account_id IN (SELECT id FROM loc WHERE revenue > 0 AND months > 0)
           AND o.ship_date IS NOT NULL
           AND o.ship_date <= ${slots.asOf}::date
           ${ever}
       ),
       ${runRateCtes(slots, self)},
       rr AS (SELECT loc_id AS id, rr_monthly AS monthly, rr_too_early AS early FROM rr_loc)
       SELECT l.industry,
              COUNT(*)::int AS locations,
              AVG(r.monthly) FILTER (WHERE NOT r.early AND r.monthly > 0) AS monthly,
              (COUNT(*) FILTER (WHERE r.early))::int AS too_early,
              CASE WHEN SUM(l.orders) > 0 THEN SUM(l.revenue) / SUM(l.orders) ELSE 0 END AS aov
       FROM loc l
       LEFT JOIN rr r ON r.id = l.id
       WHERE l.revenue > 0 AND l.months > 0
       GROUP BY 1`,
      params,
    ),
  );
}

async function blankIndustry(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const scope = industryOrderScope(query, period, params);
  const needsType = `NULLIF(btrim(${resolvedIndustrySql()}), '') IS NULL`;
  const [countRows, nameRows] = await Promise.all([
    sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT COUNT(DISTINCT a.id)::int AS count
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND ${needsType}
         ${scope}`,
      params,
    ),
    sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT a.id::text AS id, a.name
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND ${needsType}
         ${scope}
       GROUP BY a.id, a.name
       ORDER BY SUM(o.revenue) DESC, a.name
       LIMIT ${NAME_LIMIT}`,
      params,
    ),
  ]);
  return {
    total: num(rows(countRows)[0]?.count),
    names: rows(nameRows).map(accountName),
  };
}

async function cohortNames(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  health: { lifetime: number },
) {
  if (query.cohort !== "lifetime") return null;
  const built = rolled(organizationId, query);
  const result = rows(
    await sql.query(
      `${built.sql}
       SELECT id, name
       FROM rolled
       ORDER BY name
       LIMIT ${NAME_LIMIT}`,
      built.params,
    ),
  );
  return { total: health.lifetime, names: result.map(accountName) };
}

function rolled(organizationId: string, query: SalesQuery) {
  const params: unknown[] = [];
  const org = bind(params, organizationId);
  const paid = retailerRevenueOrderSql();
  const region = overviewLandedSql(query.region, params);
  const sql = `WITH rolled AS (
    SELECT a.id::text AS id, a.name
    FROM accounts a
    JOIN orders o ON o.account_id = a.id
    WHERE a.organization_id = ${org}
      AND o.organization_id = ${org}
      AND o.ship_date IS NOT NULL
      AND ${paid}
      ${region}
      ${excludeDistributorAccountSql("a")}
    GROUP BY a.id, a.name
  )`;
  return { sql, params };
}

const RETAILER_CHANNEL = `CASE
  WHEN o.ordering_method = 'Direct' AND o.direction = 'direct' AND o.exclude_from_direct = false THEN 'Direct'
  WHEN o.ordering_method = 'KEHE' AND o.direction = 'through' THEN 'KEHE'
  WHEN o.ordering_method = 'UNFI' AND o.direction = 'through' THEN 'UNFI'
  ELSE 'DSD'
END`;

async function loadRetentionSections(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  period: OverviewListPeriod,
  today: string,
): Promise<RetentionSections> {
  const [locations, reorderRows] = await Promise.all([
    loadOverviewDetailRows(query.region, period, "location"),
    loadReorderAccounts(sql, organizationId, query, today),
  ]);
  const breakoutAccounts: AccountDetailAccount[] = [];
  for (const row of locations) {
    breakoutAccounts.push({
      industry: row.industryType,
      channel: row.channel,
      revenue: row.revenue,
      locations: 1,
    });
  }
  const summary = accountDetailsBreakout(breakoutAccounts);
  const years = retentionYearOptions(today);
  const grouped = new Map<number, ReorderAccount[]>(years.map((year) => [year, []]));
  for (const row of reorderRows) {
    const channel = retentionChannel(text(row.channel));
    const firstOrder = text(row.first_order).slice(0, 10);
    if (!channel || !firstOrder) continue;
    const year = Number(firstOrder.slice(0, 4));
    grouped.get(year)?.push({
      industry: text(row.industry) || "Needs a type",
      channel,
      firstOrder,
      secondOrder: text(row.second_order).slice(0, 10) || null,
    });
  }
  return {
    periodRevenue: summary.totalRevenue,
    locationCount: summary.locations,
    breakout: summary.rows,
    reorderYears: years.map((year) => ({
      year,
      rows: reorderCurveRows(grouped.get(year) ?? [], today),
    })),
    defaultYear: defaultRetentionYear(today),
  };
}

function mapAccountDetailRows(detailRows: Record<string, unknown>[]): AccountDetailRetailer[] {
  const mapped: AccountDetailRetailer[] = [];
  let totalRevenue = 0;
  for (const row of detailRows) {
    const channel = retentionChannel(text(row.channel));
    if (!channel) continue;
    const revenue = num(row.period_revenue);
    if (revenue === 0) continue;
    totalRevenue += revenue;
    mapped.push({
      id: text(row.id),
      name: text(row.name),
      hubspotUrl: hubspotCompanyUrl(blank(row.hubspot_id)),
      industryType: text(row.industry) || "Needs a type",
      channel,
      owner: blank(row.owner_name),
      revenue,
      share: 0,
      locations: Math.max(1, num(row.locations)),
    });
  }
  for (const row of mapped) {
    row.share = totalRevenue > 0 ? row.revenue / totalRevenue : 0;
  }
  mapped.sort((left, right) => right.revenue - left.revenue || left.name.localeCompare(right.name));
  return mapped;
}

async function loadAccountDetailGrain(
  sql: Sql,
  organizationId: string,
  regionKey: RegionKey,
  period: OverviewListPeriod,
  grain: OverviewGrain,
) {
  const params: unknown[] = [organizationId];
  const region = overviewLandedSql(regionKey, params);
  const periodSql = between("o.ship_date", period.from, period.to, params);
  if (grain === "location") {
    return rows(
      await sql.query(
        `WITH ${hubspotIndustryCte()},
         paid AS (
           SELECT
             a.id,
             a.name,
             CASE WHEN a.source = 'hubspot' THEN a.external_id ELSE h.hubspot_external_id END AS hubspot_id,
             COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), 'Needs a type') AS industry,
             NULLIF(btrim(a.owner_name), '') AS owner_name,
             o.ship_date,
             o.revenue,
             ${RETAILER_CHANNEL} AS channel
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           ${hubspotIndustryJoin()}
           WHERE o.organization_id = $1
             AND a.organization_id = $1
             AND o.ship_date IS NOT NULL
             AND ${hubspotRetailerPaidSql("o")}
             AND ${periodSql}
             ${region}
             ${excludeDistributorAccountSql("a")}
         ),
         primary_channel AS (
           SELECT DISTINCT ON (id) id, channel
           FROM paid
           ORDER BY id, revenue DESC, ship_date DESC, channel
         )
         SELECT
           p.id::text AS id,
           p.name,
           MAX(p.hubspot_id) AS hubspot_id,
           MAX(p.industry) AS industry,
           MAX(p.owner_name) AS owner_name,
           SUM(p.revenue) AS period_revenue,
           1::int AS locations,
           c.channel
         FROM paid p
         JOIN primary_channel c ON c.id = p.id
         GROUP BY p.id, p.name, c.channel
         HAVING SUM(p.revenue) <> 0`,
        params,
      ),
    );
  }
  const rollup = accountRollupKeySql("a");
  return rows(
    await sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()},
       paid AS (
         SELECT
           ${rollup} AS rollup_key,
           a.id AS location_id,
           COALESCE(NULLIF(btrim(parent.name), ''), NULLIF(btrim(a.chain_name), ''), a.name) AS name,
           CASE
             WHEN parent.id IS NOT NULL AND parent.source = 'hubspot' THEN parent.external_id
             WHEN a.source = 'hubspot' THEN a.external_id
             ELSE h.hubspot_external_id
           END AS hubspot_id,
           COALESCE(
             NULLIF(btrim(parent.industry_type), ''),
             NULLIF(btrim(${resolvedIndustrySql()}), ''),
             'Needs a type'
           ) AS industry,
           COALESCE(NULLIF(btrim(parent.owner_name), ''), NULLIF(btrim(a.owner_name), '')) AS owner_name,
           o.ship_date,
           o.revenue,
           ${RETAILER_CHANNEL} AS channel
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${accountRootJoinSql("a")}
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND a.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${hubspotRetailerPaidSql("o")}
           AND ${periodSql}
           ${region}
           ${excludeDistributorAccountSql("a")}
       ),
       channel_totals AS (
         SELECT rollup_key, channel, SUM(revenue) AS channel_revenue
         FROM paid
         GROUP BY rollup_key, channel
       ),
       primary_channel AS (
         SELECT DISTINCT ON (rollup_key) rollup_key, channel
         FROM channel_totals
         ORDER BY rollup_key, channel_revenue DESC, channel
       )
       SELECT
         p.rollup_key AS id,
         MAX(p.name) AS name,
         MAX(p.hubspot_id) AS hubspot_id,
         MAX(p.industry) AS industry,
         MAX(p.owner_name) AS owner_name,
         SUM(p.revenue) AS period_revenue,
         COUNT(DISTINCT p.location_id)::int AS locations,
         c.channel
       FROM paid p
       JOIN primary_channel c ON c.rollup_key = p.rollup_key
       GROUP BY p.rollup_key, c.channel
       HAVING SUM(p.revenue) <> 0`,
      params,
    ),
  );
}

async function loadReorderAccounts(sql: Sql, organizationId: string, query: SalesQuery, today: string) {
  const params: unknown[] = [organizationId];
  const region = overviewLandedSql(query.region, params);
  const [fromYear] = retentionYearOptions(today);
  const from = bind(params, `${fromYear}-01-01`);
  const to = bind(params, `${Number(today.slice(0, 4))}-12-31`);
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       paid AS (
         SELECT
           a.id,
           COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), 'Needs a type') AS industry,
           o.ship_date,
           o.revenue,
           ${RETAILER_CHANNEL} AS channel
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND a.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${hubspotRetailerPaidSql("o")}
           ${region}
           ${excludeDistributorAccountSql("a")}
       ),
       ranked AS (
         SELECT
           id,
           industry,
           ship_date,
           channel,
           ROW_NUMBER() OVER (PARTITION BY id ORDER BY ship_date, revenue DESC, channel) AS n
         FROM paid
       )
       SELECT
         MAX(industry) AS industry,
         (MIN(ship_date) FILTER (WHERE n = 1))::text AS first_order,
         (MIN(ship_date) FILTER (WHERE n = 2))::text AS second_order,
         MIN(channel) FILTER (WHERE n = 1) AS channel
       FROM ranked
       GROUP BY id
       HAVING (MIN(ship_date) FILTER (WHERE n = 1)) >= ${from}::date
          AND (MIN(ship_date) FILTER (WHERE n = 1)) <= ${to}::date`,
      params,
    ),
  );
}

function between(column: string, from: string | null, to: string | null, params: unknown[]) {
  if (!from || !to) return "TRUE";
  params.push(from, to);
  return `${column} >= $${params.length - 1}::date AND ${column} <= $${params.length}::date`;
}

function bind(params: unknown[], value: unknown) {
  params.push(value);
  return `$${params.length}`;
}

function rows(value: unknown) {
  return Array.isArray(value) ? (value as SqlRow[]) : [];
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

function blank(value: unknown) {
  const trimmed = text(value).trim();
  return trimmed || null;
}
