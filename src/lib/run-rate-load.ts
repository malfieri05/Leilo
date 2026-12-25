import { cacheLife, cacheTag } from "next/cache";
import { distributorIndustrySql } from "@/config/distributor-industries";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, type Sql } from "@/lib/db";
import { industrySql } from "@/lib/directory/sql";
import { averageRunRate, parentRunRateFromRow, runRateWindow, type ParentRunRate, type RunRateAverage } from "@/lib/run-rate";
import { runRateCtes, selfPaidSql } from "@/lib/run-rate-sql";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { overviewLandedSql } from "@/lib/sources/landed-state";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

export type LocationAverage = RunRateAverage & {
  territory: RegionKey;
  asOf: string;
  /** Same average over established locations only (first paid order 12+ full months before `asOf`). */
  established: RunRateAverage;
};

/**
 * Average revenue per location for a territory: the mean annualized run rate of the locations that count (not too
 * early, revenue in their window), plus the same over established locations only. Shared and keyed by data version.
 */
export async function avgRevenuePerLocation({ territory, asOf }: { territory: RegionKey; asOf: string }): Promise<LocationAverage | null> {
  if (!hasDatabase() || !getSql()) return null;
  return dataGeneration().then((generation) => avgRevenuePerLocationFor(generation, territory, asOf));
}

export async function avgRevenuePerLocationFor(generation: number, territory: RegionKey, asOf: string): Promise<LocationAverage> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  return queryLocationAverage(sql, await leiloOrganizationId(sql), territory, asOf);
}

export async function queryLocationAverage(sql: Sql, organizationId: string, territory: RegionKey, asOf: string): Promise<LocationAverage> {
  const rows = averagedLocations(await queryLocationRunRates(sql, organizationId, territory, asOf));
  const window = runRateWindow(asOf);
  return {
    ...averageRunRate(rows),
    territory,
    asOf,
    established: averageRunRate(rows.filter((row) => row.firstOrder != null && row.firstOrder <= window.from)),
  };
}

export type LocationRunRateRow = {
  locationId: string;
  rootId: string;
  firstOrder: string | null;
  monthly: number;
  tooEarly: boolean;
  /** For a store of a self-distribution chain, the chain's active locations (its rate is the chain's ÷ this); else 1. */
  share: number;
  selfDistribution: boolean;
  /**
   * A distributor or sub-distributor Industry Type (`distributor-industries.ts`): the location's own, or for a store of a
   * self-distribution chain with none of its own, the chain parent's. Left out of every average (`averagedLocations`).
   */
  distributor: boolean;
};

/**
 * The locations an average counts. Only stores with orders have a row, so a self-distribution chain is replaced by
 * one row per active store, each at the chain's run rate ÷ active stores, however many of them the orders sit on.
 * Distributors and sub-distributors (by Industry Type) are not customers: their sales still count in revenue totals,
 * but they are not locations in an average.
 */
export function averagedLocations(rows: readonly LocationRunRateRow[]): LocationRunRateRow[] {
  const out: LocationRunRateRow[] = [];
  const chains = new Map<string, LocationRunRateRow>();
  for (const row of rows) {
    if (row.distributor) continue;
    if (!row.selfDistribution) out.push(row);
    else if (!chains.has(row.rootId)) chains.set(row.rootId, row);
  }
  for (const row of chains.values()) {
    for (let i = 0; i < Math.max(1, row.share); i += 1) out.push(row);
  }
  return out;
}

/** Every location's run rate in a territory as of a day. */
export async function queryLocationRunRates(sql: Sql, organizationId: string, territory: RegionKey, asOf: string): Promise<LocationRunRateRow[]> {
  const rows = await runRateQuery(sql, organizationId, territory, asOf, (asOfSlot) =>
    `SELECT x.loc_id::text AS loc_id, x.root_id::text AS root_id, x.rr_first::text AS rr_first, x.rr_monthly, x.rr_too_early, x.rr_share,
            x.rr_self, ${asOfSlot}::text AS rr_as_of,
            ${distributorIndustrySql(`CASE WHEN x.rr_self THEN COALESCE(${industrySql("h", "a")}, ${industrySql("hr", "r")}) ELSE ${industrySql("h", "a")} END`)} AS rr_distributor
     FROM rr_loc x
     JOIN accounts a ON a.id = x.loc_id
     LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
     LEFT JOIN accounts r ON r.id = x.root_id
     LEFT JOIN hubspot_industry hr ON hr.lookup_key = 'id:' || r.external_id`);
  return rows.map((row) => ({
    locationId: String(row.loc_id),
    rootId: String(row.root_id),
    firstOrder: row.rr_first ? String(row.rr_first).slice(0, 10) : null,
    monthly: Number(row.rr_monthly ?? 0) || 0,
    tooEarly: row.rr_too_early === true,
    share: Number(row.rr_share ?? 1) || 1,
    selfDistribution: row.rr_self === true,
    distributor: row.rr_distributor === true,
  }));
}

/** Every parent's run rate (rr_root) in a territory as of a day, by chain root id. */
export async function queryParentRunRates(sql: Sql, organizationId: string, territory: RegionKey, asOf: string): Promise<Map<string, ParentRunRate>> {
  const rows = await runRateQuery(sql, organizationId, territory, asOf, (asOfSlot) =>
    `SELECT root_id::text AS root_id, rr_monthly, rr_too_early, rr_counted, rr_too_early_count, rr_self,
            rr_first::text AS rr_first, rr_window, rr_to_date, ${asOfSlot}::text AS rr_as_of
     FROM rr_root`);
  return new Map(rows.map((row) => [String(row.root_id), parentRunRateFromRow(row)]));
}

/**
 * The run-rate columns (`rr_first`, `rr_window`, `rr_to_date`, `rr_share`, `rr_self`, `rr_as_of`) for a store of a
 * self-distribution chain that has no orders of its own: the chain's figures and active store count, as the Retailer
 * Map popup shows. Null when the chain is not self-distribution. Reads only the chain's orders.
 */
export async function queryChainStoreRunRateRow(
  sql: Sql,
  organizationId: string,
  territory: RegionKey,
  asOf: string,
  rootId: string,
): Promise<Record<string, unknown> | null> {
  const rows = await runRateQuery(sql, organizationId, territory, asOf, (asOfSlot, bind) =>
    `SELECT c.rr_first::text AS rr_first, c.rr_window, c.rr_to_date, GREATEST(n.active, 1) AS rr_share, TRUE AS rr_self,
            ${asOfSlot}::text AS rr_as_of
     FROM rr_self_in c JOIN rr_self_n n ON n.root_id = c.root_id
     WHERE c.root_id = ${bind(rootId)}::uuid`);
  return rows[0] ?? null;
}

async function runRateQuery(
  sql: Sql,
  organizationId: string,
  territory: RegionKey,
  asOf: string,
  select: (asOfSlot: string, bind: (value: unknown) => string) => string,
): Promise<Record<string, unknown>[]> {
  const params: unknown[] = [organizationId];
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const window = runRateWindow(asOf);
  const slots = { asOf: bind(asOf), from: bind(window.from), to: bind(window.to) };
  const region = overviewLandedSql(territory, params);
  const self = selfPaidSql(territory, params);
  const text = `WITH ${accountRootsCte()}, ${hubspotIndustryCte()},
  tree AS (
    SELECT a.id, ${accountRootSql("a")} AS root_id FROM accounts a WHERE a.organization_id = $1 AND a.source = 'hubspot'
  ),
  paid AS (
    SELECT a.id AS loc_id, t.root_id, o.ship_date, o.revenue
    FROM orders o
    JOIN accounts a ON a.id = o.account_id
    JOIN tree t ON t.id = a.id
    WHERE o.organization_id = $1 AND a.organization_id = $1 AND o.ship_date IS NOT NULL
      AND ${hubspotRetailerPaidSql("o")}
      ${region}
      ${excludeDistributorAccountSql("a")}
  ),
  ${runRateCtes(slots, self)}
  ${select(slots.asOf, bind)}`;
  return (await sql.query(text, params)) as Record<string, unknown>[];
}
