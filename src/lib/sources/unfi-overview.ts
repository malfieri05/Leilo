import { dataGeneration } from "@/lib/data-generation";
import { loadChannelPods, type ChannelPods } from "@/lib/sources/channel-pods";
import { cacheLife, cacheTag } from "next/cache";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { utcToday } from "@/lib/sources/utc-today";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError } from "@/lib/db";
import {
  industryTotals,
  salesSyncedAt,
  salesTotals,
  skuCuts,
  type ThroughIndustryRow,
  type ThroughSkuRow,
} from "@/lib/sources/distributor-through-queries";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import {
  accountRegionSql,
  accountsTrendBuckets,
  channelCustomerTypeTrend,
  channelOrderingHealth,
  revenueTrendBuckets,
  topAccountLeaders,
  topAccounts,
  type HealthSnapshot,
  type RetailerPresenceTrend,
  type TopAccountRow,
} from "@/lib/sources/channel-trends";
import { distributorFlowForChannel, type DistributorFlowRow } from "@/lib/sources/sales-to-through";
import { invoiceChannelRevenue, invoiceChannelWhere } from "@/lib/sources/invoice-channel";
import { salesToDcTrends } from "@/lib/sources/sales-to-dc-trends";
import type { ProductFamily, RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";
import type { TrendPoint, TrendSeries } from "@/lib/sources/trend-buckets";
import { leaderTotals, withLeaderRunRates, withShares } from "@/lib/sources/leader-shares";

export type UnfiOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      locations: number;
      accounts: number;
      revenue: number;
      priorRevenue: number | null;
      throughRevenue: number;
      throughPriorRevenue: number | null;
      skusCarried: number;
      pods: ChannelPods;
      skus: ThroughSkuRow[];
      families: { family: ProductFamily; revenue: number }[];
      industry: ThroughIndustryRow[];
      salesSyncedAt: string | null;
      latestShip: string | null;
      distributorFlow: DistributorFlowRow;
      revenueTrend: TrendPoint[];
      accountsTrend: RetailerPresenceTrend;
      salesToByDc: TrendSeries[];
      topRetailers: TopAccountRow[];
      accountLeaders: TopAccountRow[];
      health: HealthSnapshot;
      customerTypes: TrendSeries[];
    };

type UnfiReady = Extract<UnfiOverview, { state: "ready" }>;

export type UnfiHero = Pick<
  UnfiReady,
  | "locations"
  | "accounts"
  | "revenue"
  | "priorRevenue"
  | "throughRevenue"
  | "throughPriorRevenue"
  | "skusCarried"
  | "pods"
  | "salesSyncedAt"
  | "latestShip"
  | "distributorFlow"
  | "revenueTrend"
  | "health"
>;

export type UnfiRest = Pick<
  UnfiReady,
  | "skus"
  | "pods"
  | "families"
  | "industry"
  | "revenueTrend"
  | "accountsTrend"
  | "salesToByDc"
  | "topRetailers"
  | "accountLeaders"
  | "customerTypes"
>;

export type UnfiBand<T> = { state: "no-database" } | { state: "error"; message: string } | ({ state: "ready" } & T);

export async function loadUnfiOverview(region: RegionKey, period: ResolvedPeriod, today: string): Promise<UnfiOverview> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const utcDay = await utcToday();
    const [hero, rest] = await Promise.all([cachedUnfiHero(region, period, today), cachedUnfiRest(region, period, utcDay)]);
    return { state: "ready", ...hero, ...rest };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

export function loadUnfiHero(region: RegionKey, period: ResolvedPeriod, today: string) {
  return unfiBand(() => cachedUnfiHero(region, period, today));
}

export function loadUnfiRest(region: RegionKey, period: ResolvedPeriod, utcDay?: string) {
  return unfiBand(async () => cachedUnfiRest(region, period, utcDay ?? (await utcToday())));
}

function unfiBand<T>(load: () => Promise<T>): Promise<UnfiBand<T>> {
  if (!hasDatabase() || !getSql()) return Promise.resolve({ state: "no-database" });
  return load()
    .then((data) => ({ state: "ready" as const, ...data }))
    .catch((error: unknown) => ({ state: "error" as const, message: publicError(error) }));
}

async function unfiDb() {
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  return { sql, organizationId };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedUnfiHero(region: RegionKey, period: ResolvedPeriod, today: string): Promise<UnfiHero> {
  return dataGeneration().then((generation) => cachedUnfiHeroFor(generation, region, period, today));
}

async function cachedUnfiHeroFor(generation: number, region: RegionKey, period: ResolvedPeriod, today: string): Promise<UnfiHero> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await unfiDb();
  const trendScope = unfiScope(organizationId, region);
  const salesToScope = unfiSalesToScope(organizationId, region);
  const [pods, sales, salesTo, synced, distributorFlow, revenueTrend, health] = await Promise.all([
    loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "unfi", partner: null }),
    salesTotals(sql, organizationId, "unfi", region, period),
    invoiceChannelRevenue(sql, organizationId, "UNFI", region, period),
    salesSyncedAt(sql, organizationId, "unfi"),
    distributorFlowForChannel(sql, organizationId, "UNFI", region, period),
    revenueTrendBuckets(sql, salesToScope, period, today),
    channelOrderingHealth(sql, trendScope, period, today, region, "UNFI"),
  ]);
  return {
    locations: sales.locations,
    accounts: sales.accounts,
    revenue: salesTo.revenue,
    priorRevenue: period.compareFrom ? salesTo.priorRevenue : null,
    throughRevenue: sales.revenue,
    throughPriorRevenue: period.compareFrom ? sales.priorRevenue : null,
    skusCarried: sales.skus,
    pods,
    salesSyncedAt: synced,
    latestShip: sales.latestShip,
    distributorFlow,
    revenueTrend,
    health,
  };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedUnfiRest(region: RegionKey, period: ResolvedPeriod, today: string): Promise<UnfiRest> {
  return dataGeneration().then((generation) => cachedUnfiRestFor(generation, region, period, today));
}

async function cachedUnfiRestFor(generation: number, region: RegionKey, period: ResolvedPeriod, today: string): Promise<UnfiRest> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await unfiDb();
  const trendScope = unfiScope(organizationId, region);
  const podsLoad = loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "unfi", partner: null });
  const totalsLoad = leaderTotals(sql, organizationId, region, period, today);
  const [cuts, industry, revenueTrend, accountsTrend, salesToByDc, topRetailers, accountLeaders, customerTypes] =
    await Promise.all([
      skuCuts(sql, organizationId, "unfi", region, period),
      industryTotals(sql, organizationId, "unfi", region, period),
      revenueTrendBuckets(sql, trendScope, period, today),
      accountsTrendBuckets(sql, trendScope, period, today),
      salesToDcTrends(sql, organizationId, "UNFI", region, period, today),
      topAccounts(sql, trendScope, period, today),
      topAccountLeaders(sql, trendScope, period, today),
      channelCustomerTypeTrend(sql, organizationId, region, "UNFI", period, today),
    ]);
  return {
    skus: cuts.skus,
    pods: await podsLoad,
    families: cuts.families,
    industry,
    revenueTrend,
    accountsTrend,
    salesToByDc,
    topRetailers: withShares(topRetailers, "unfi", await totalsLoad),
    accountLeaders: await withLeaderRunRates(sql, organizationId, region, "unfi", period, today, withShares(accountLeaders, "unfi", await totalsLoad)),
    customerTypes,
  };
}

function unfiScope(organizationId: string, region: RegionKey) {
  const params: unknown[] = [organizationId];
  const regionSql = accountRegionSql(region, params);
  return { params, whereSql: `${channelThroughPredicate("UNFI")} ${regionSql}` };
}

function unfiSalesToScope(organizationId: string, region: RegionKey) {
  const params: unknown[] = [organizationId];
  return { params, whereSql: invoiceChannelWhere("UNFI", region, params) };
}
