import { cacheLife, cacheTag } from "next/cache";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, type Sql } from "@/lib/db";
import { averageRunRate, parentRunRateFromRow, runRateWindow, type ParentRunRate, type RunRateAverage } from "@/lib/run-rate";
import { runRateCtes, selfPaidSql } from "@/lib/run-rate-sql";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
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
  const rows = await queryLocationRunRates(sql, organizationId, territory, asOf);
  const window = runRateWindow(asOf);
  return {
    ...averageRunRate(rows),
    territory,
    asOf,
    established: averageRunRate(rows.filter((row) => row.firstOrder != null && row.firstOrder <= window.from)),
  };
}

export type LocationRunRateRow = { locationId: string; rootId: string; firstOrder: string | null; monthly: number; tooEarly: boolean };

/** Every location's run rate in a territory as of a day. */
export async function queryLocationRunRates(sql: Sql, organizationId: string, territory: RegionKey, asOf: string): Promise<LocationRunRateRow[]> {
  const rows = await runRateQuery(sql, organizationId, territory, asOf, (asOfSlot) =>
    `SELECT loc_id::text AS loc_id, root_id::text AS root_id, rr_first::text AS rr_first, rr_monthly, rr_too_early, ${asOfSlot}::text AS rr_as_of FROM rr_loc`);
  return rows.map((row) => ({
    locationId: String(row.loc_id),
    rootId: String(row.root_id),
    firstOrder: row.rr_first ? String(row.rr_first).slice(0, 10) : null,
    monthly: Number(row.rr_monthly ?? 0) || 0,
    tooEarly: row.rr_too_early === true,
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

async function runRateQuery(
  sql: Sql,
  organizationId: string,
  territory: RegionKey,
  asOf: string,
  select: (asOfSlot: string) => string,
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
  const text = `WITH ${accountRootsCte()},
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
  ${select(slots.asOf)}`;
  return (await sql.query(text, params)) as Record<string, unknown>[];
}
