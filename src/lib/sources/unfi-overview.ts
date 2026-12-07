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

export async function loadUnfiOverview(region: RegionKey, period: ResolvedPeriod, today: string): Promise<UnfiOverview> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return await cachedUnfiOverview(region, period, today);
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function cachedUnfiOverview(
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
): Promise<Extract<UnfiOverview, { state: "ready" }>> {
  "use cache";
  cacheLife("hours");
  cacheTag("sales-reports");
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
    const trendScope = unfiScope(organizationId, region);
    const [sales, cuts, industry, synced, distributorFlow, revenueTrend, health] = await Promise.all([
      salesTotals(sql, organizationId, "unfi", region, period),
      skuCuts(sql, organizationId, "unfi", region, period),
      industryTotals(sql, organizationId, "unfi", region, period),
      salesSyncedAt(sql, organizationId, "unfi"),
      distributorFlowForChannel(sql, organizationId, "UNFI", region, period),
      revenueTrendBuckets(sql, trendScope, period, today),
      healthSnapshot(sql, trendScope, period, today),
    ]);
    return {
      state: "ready",
      locations: sales.locations,
      accounts: sales.accounts,
      revenue: sales.revenue,
      priorRevenue: period.compareFrom ? sales.priorRevenue : null,
      skusCarried: sales.skus,
      pods: sales.pods,
      skus: cuts.skus,
      families: cuts.families,
      industry,
      salesSyncedAt: synced,
      latestShip: sales.latestShip,
      distributorFlow,
      revenueTrend,
      health,
    };
}

function unfiScope(organizationId: string, region: RegionKey) {
  const params: unknown[] = [organizationId];
  const regionSql = accountRegionSql(region, params);
  return { params, whereSql: `${channelThroughPredicate("UNFI")} ${regionSql}` };
}
