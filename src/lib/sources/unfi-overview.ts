import { cacheLife, cacheTag } from "next/cache";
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
import { accountRegionSql, healthSnapshot, revenueTrendBuckets, type HealthSnapshot } from "@/lib/sources/channel-trends";
import { distributorFlowForChannel, type DistributorFlowRow } from "@/lib/sources/sales-to-through";
import type { ProductFamily, RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

export type UnfiOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      locations: number;
      accounts: number;
      revenue: number;
      priorRevenue: number | null;
      skusCarried: number;
      pods: number;
      skus: ThroughSkuRow[];
      families: { family: ProductFamily; revenue: number }[];
      industry: ThroughIndustryRow[];
      salesSyncedAt: string | null;
      latestShip: string | null;
      distributorFlow: DistributorFlowRow;
      revenueTrend: TrendPoint[];
      health: HealthSnapshot;
    };

type UnfiReady = Extract<UnfiOverview, { state: "ready" }>;

export type UnfiHero = Pick<
  UnfiReady,
  | "locations"
  | "accounts"
  | "revenue"
  | "priorRevenue"
  | "skusCarried"
  | "pods"
  | "salesSyncedAt"
  | "latestShip"
  | "distributorFlow"
  | "revenueTrend"
  | "health"
>;

export type UnfiRest = Pick<UnfiReady, "skus" | "families" | "industry">;

export type UnfiBand<T> = { state: "no-database" } | { state: "error"; message: string } | ({ state: "ready" } & T);

export async function loadUnfiOverview(region: RegionKey, period: ResolvedPeriod, today: string): Promise<UnfiOverview> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const [hero, rest] = await Promise.all([cachedUnfiHero(region, period, today), cachedUnfiRest(region, period)]);
    return { state: "ready", ...hero, ...rest };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

export function loadUnfiHero(region: RegionKey, period: ResolvedPeriod, today: string) {
  return unfiBand(() => cachedUnfiHero(region, period, today));
}

export function loadUnfiRest(region: RegionKey, period: ResolvedPeriod) {
  return unfiBand(() => cachedUnfiRest(region, period));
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

async function cachedUnfiHero(region: RegionKey, period: ResolvedPeriod, today: string): Promise<UnfiHero> {
  "use cache";
  cacheLife("hours");
  cacheTag("sales-reports");
  const { sql, organizationId } = await unfiDb();
  const trendScope = unfiScope(organizationId, region);
  const salesPromise = salesTotals(sql, organizationId, "unfi", region, period);
  const [sales, synced, distributorFlow, revenueTrend, health] = await Promise.all([
    salesPromise,
    salesSyncedAt(sql, organizationId, "unfi"),
    distributorFlowForChannel(sql, organizationId, "UNFI", region, period, salesPromise),
    revenueTrendBuckets(sql, trendScope, period, today),
    healthSnapshot(sql, trendScope, period, today),
  ]);
  return {
    locations: sales.locations,
    accounts: sales.accounts,
    revenue: sales.revenue,
    priorRevenue: period.compareFrom ? sales.priorRevenue : null,
    skusCarried: sales.skus,
    pods: sales.pods,
    salesSyncedAt: synced,
    latestShip: sales.latestShip,
    distributorFlow,
    revenueTrend,
    health,
  };
}

async function cachedUnfiRest(region: RegionKey, period: ResolvedPeriod): Promise<UnfiRest> {
  "use cache";
  cacheLife("hours");
  cacheTag("sales-reports");
  const { sql, organizationId } = await unfiDb();
  const [cuts, industry] = await Promise.all([
    skuCuts(sql, organizationId, "unfi", region, period),
    industryTotals(sql, organizationId, "unfi", region, period),
  ]);
  return { skus: cuts.skus, families: cuts.families, industry };
}

function unfiScope(organizationId: string, region: RegionKey) {
  const params: unknown[] = [organizationId];
  const regionSql = accountRegionSql(region, params);
  return { params, whereSql: `${channelThroughPredicate("UNFI")} ${regionSql}` };
}
