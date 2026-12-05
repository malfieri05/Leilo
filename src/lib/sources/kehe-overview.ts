import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { industryTotals, salesSyncedAt, salesTotals, skuCuts } from "@/lib/sources/distributor-through-queries";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { fillRate } from "@/lib/sources/kehe-model";
import { classifyKeheStockRow, stockIntegrityWarnings, type StockFlag } from "@/lib/sources/kehe-stock-flags";
import { distributorFlowForChannel, type DistributorFlowRow } from "@/lib/sources/sales-to-through";
import { accountRollupKeySql } from "@/lib/sources/account-hierarchy";
import { storeRegionSql } from "@/lib/sources/landed-state";
import {
  cityFromAccountAddress,
  type ProductFamily,
  type RegionKey,
  type ResolvedPeriod,
} from "@/lib/sources/sales-overview-model";
import { accountsTrendBuckets, accountRegionSql, revenueTrendBuckets, type TopAccountRow } from "@/lib/sources/channel-trends";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedCustomerSql } from "@/lib/sources/direct-model";
import { groupStockHistory, type StockHistorySeries } from "@/lib/sources/kehe-stock-history";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

export type KeheName = { id: string; name: string };

export type KeheStockCell = {
  dcCode: string;
  dcName: string;
  upc: string;
  description: string | null;
  flag: StockFlag;
  nearMiss: boolean;
  qtyOnHand: number;
  qtyOnPo: number;
  weeksOnHand: number;
  weeksOnPo: number;
  combinedWeeks: number;
  qtyOnSalesOrder: number;
  note: string | null;
};

export type KeheOverview =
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
      fillRate: number | null;
      casesOrdered: number;
      casesShipped: number;
      shortShips: { name: string; ordered: number; shipped: number; fill: number }[];
      skus: { sku: string; productName: string; revenue: number; pods: number }[];
      topRetailers: TopAccountRow[];
      accountLeaders: TopAccountRow[];
      families: { family: ProductFamily; revenue: number }[];
      industry: { type: string; accounts: number; revenue: number; share: number }[];
      salesSyncedAt: string | null;
      stockSyncedAt: string | null;
      latestShip: string | null;
      revenueTrend: TrendPoint[];
      accountsTrend: TrendPoint[];
      stockHistory: StockHistorySeries[];
      stock: KeheStockCell[];
      nearMisses: KeheStockCell[];
      warnings: { code: string; message: string }[];
      newAccounts: KeheName[];
      health: { lifetime: number; types: { type: string; count: number }[] };
      distributorFlow: DistributorFlowRow;
    };

export async function loadKeheOverview(
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
): Promise<KeheOverview> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const trendScope = keheScope(organizationId, region);
    const [sales, cuts, fill, industry, salesSync, stockSync, stockPair, growth, distributorFlow, skuNames, topRetailers, revenueTrend, accountsTrend, historyRows] =
      await Promise.all([
      salesTotals(sql, organizationId, "kehe", region, period),
      skuCuts(sql, organizationId, "kehe", region, period),
      fillTotals(sql, organizationId, region, period),
      industryTotals(sql, organizationId, "kehe", region, period),
      salesSyncedAt(sql, organizationId, "kehe"),
      stockSyncedAt(sql, organizationId),
      latestStockPair(sql, organizationId),
      growthSlice(sql, organizationId, region, period),
      distributorFlowForChannel(sql, organizationId, "KEHE", region, period),
      loadSkuDisplayMap(sql, organizationId),
      topKeheRetailers(sql, organizationId, region, period),
      revenueTrendBuckets(sql, trendScope, period, today),
      accountsTrendBuckets(sql, trendScope, period, today),
      stockHistoryRows(sql, organizationId),
    ]);

    const stockView = decorateStock(stockPair.current, stockPair.prior, skuNames);
    return {
      state: "ready",
      locations: sales.locations,
      accounts: sales.accounts,
      revenue: sales.revenue,
      priorRevenue: period.compareFrom ? sales.priorRevenue : null,
      skusCarried: sales.skus,
      pods: sales.pods,
      fillRate: fillRate(fill.shipped, fill.ordered),
      casesOrdered: fill.ordered,
      casesShipped: fill.shipped,
      shortShips: fill.shortShips,
      skus: cuts.skus.map((row) => ({
        sku: row.sku,
        productName: resolveSkuDisplayName(row.sku, row.title, skuNames),
        revenue: row.revenue,
        pods: row.pods,
      })),
      topRetailers: topRetailers.locations,
      accountLeaders: topRetailers.accounts,
      families: cuts.families,
      industry,
      salesSyncedAt: salesSync,
      stockSyncedAt: stockSync,
      latestShip: sales.latestShip,
      revenueTrend,
      accountsTrend,
      stockHistory: groupStockHistory(
        historyRows.map((row) => ({
          ...row,
          description: resolveSkuDisplayName(row.upc, row.description, skuNames) || row.description,
        })),
      ),
      stock: stockView.cells,
      nearMisses: stockView.nearMisses,
      warnings: stockView.warnings,
      newAccounts: growth.newAccounts,
      health: growth.health,
      distributorFlow,
    };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** Fill rate is HubSpot `#K-` through orders (product shipped / product ordered), not the KEHE sheet. */
export function keheFillOrderSql(alias = "o") {
  return channelThroughPredicate("KEHE", alias);
}

async function fillTotals(sql: Sql, organizationId: string, region: RegionKey, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const regionSql = storeRegionSql(region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const fillOrders = keheFillOrderSql();
  const totals = first(
    await sql.query(
      `SELECT
         COALESCE(SUM(l.cases_ordered), 0) AS ordered,
         COALESCE(SUM(l.cases_shipped), 0) AS shipped
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${fillOrders}
         AND ${current}
         ${regionSql}`,
      params,
    ),
  );
  const shortParams: unknown[] = [organizationId];
  const shortRegion = storeRegionSql(region, shortParams);
  const shortCurrent = between("o.ship_date", period.from, period.to, shortParams);
  const shorts = asRows(
    await sql.query(
      `SELECT
         COALESCE(a.name, 'Unassigned') AS name,
         COALESCE(SUM(l.cases_ordered), 0) AS ordered,
         COALESCE(SUM(l.cases_shipped), 0) AS shipped
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${keheFillOrderSql()}
         AND ${shortCurrent}
         ${shortRegion}
       GROUP BY 1
       HAVING COALESCE(SUM(l.cases_ordered), 0) > COALESCE(SUM(l.cases_shipped), 0)
       ORDER BY (COALESCE(SUM(l.cases_ordered), 0) - COALESCE(SUM(l.cases_shipped), 0)) DESC
       LIMIT 8`,
      shortParams,
    ),
  );
  return {
    ordered: num(totals.ordered),
    shipped: num(totals.shipped),
    shortShips: shorts.map((row) => {
      const ordered = num(row.ordered);
      const shipped = num(row.shipped);
      return { name: text(row.name), ordered, shipped, fill: ordered > 0 ? shipped / ordered : 0 };
    }),
  };
}

function keheScope(organizationId: string, region: RegionKey) {
  const params: unknown[] = [organizationId];
  const regionSql = accountRegionSql(region, params);
  return { params, whereSql: `${channelThroughPredicate("KEHE")} ${regionSql}` };
}

async function stockHistoryRows(sql: Sql, organizationId: string) {
  const rows = asRows(
    await sql.query(
      `WITH runs AS (
         SELECT sync_run_id, MAX(captured_at) AS captured_at
         FROM kehe_inventory_snapshots
         WHERE organization_id = $1
         GROUP BY sync_run_id
         ORDER BY MAX(captured_at) DESC
         LIMIT 12
       )
       SELECT r.captured_at, s.dc_code, s.dc_name, s.upc, s.description,
              s.weeks_on_hand, s.weeks_on_po, s.qty_on_hand, s.qty_on_po
       FROM kehe_inventory_snapshots s
       JOIN runs r ON r.sync_run_id = s.sync_run_id
       WHERE s.organization_id = $1
         AND s.row_kind = 'sku'
         AND btrim(s.upc) <> ''`,
      [organizationId],
    ),
  );
  return rows.map((row) => ({
    capturedAt: stamp(row.captured_at) ?? "",
    dcCode: text(row.dc_code),
    dcName: text(row.dc_name),
    upc: text(row.upc),
    description: text(row.description),
    weeksOnHand: num(row.weeks_on_hand),
    weeksOnPo: num(row.weeks_on_po),
    qtyOnHand: num(row.qty_on_hand),
    qtyOnPo: num(row.qty_on_po),
  }));
}

async function stockSyncedAt(sql: Sql, organizationId: string) {
  const row = first(
    await sql.query(
      `SELECT MAX(r.finished_at) AS finished_at
       FROM sync_runs r
       JOIN source_connections c ON c.id = r.connection_id
       WHERE c.organization_id = $1
         AND c.source = 'kehe'
         AND r.status = 'ok'
         AND c.partner = 'stock-status'`,
      [organizationId],
    ),
  );
  return stamp(row.finished_at);
}

async function latestStockPair(sql: Sql, organizationId: string) {
  const runs = asRows(
    await sql.query(
      `SELECT sync_run_id
       FROM kehe_inventory_snapshots
       WHERE organization_id = $1
       GROUP BY sync_run_id
       ORDER BY MAX(captured_at) DESC
       LIMIT 2`,
      [organizationId],
    ),
  );
  const [current, prior] = await Promise.all([
    stockRowsForRun(sql, organizationId, text(runs[0]?.sync_run_id)),
    stockRowsForRun(sql, organizationId, text(runs[1]?.sync_run_id)),
  ]);
  return { current, prior };
}

async function stockRowsForRun(sql: Sql, organizationId: string, syncRunId: string) {
  if (!syncRunId) return [];
  return asRows(
    await sql.query(
      `SELECT dc_code, dc_name, row_kind, upc, description,
              qty_on_hand, qty_on_po, weeks_on_hand, weeks_on_po, qty_on_sales_order
       FROM kehe_inventory_snapshots
       WHERE organization_id = $1 AND sync_run_id = $2`,
      [organizationId, syncRunId],
    ),
  );
}

function decorateStock(
  current: Record<string, unknown>[],
  prior: Record<string, unknown>[],
  skuNames: Awaited<ReturnType<typeof loadSkuDisplayMap>>,
) {
  const toInput = (row: Record<string, unknown>) => ({
    rowKind: text(row.row_kind) === "subtotal" ? ("subtotal" as const) : ("sku" as const),
    dcCode: text(row.dc_code),
    upc: text(row.upc),
    qtyOnHand: num(row.qty_on_hand),
    qtyOnPo: num(row.qty_on_po),
    weeksOnHand: num(row.weeks_on_hand),
    weeksOnPo: num(row.weeks_on_po),
    qtyOnSalesOrder: num(row.qty_on_sales_order),
  });
  const currentInputs = current.map(toInput);
  const priorInputs = prior.map(toInput);
  const warnings = stockIntegrityWarnings({ rows: currentInputs, prior: priorInputs });
  const cells: KeheStockCell[] = [];
  const nearMisses: KeheStockCell[] = [];
  current.forEach((row, index) => {
    const input = currentInputs[index];
    if (input.rowKind !== "sku") return;
    const classified = classifyKeheStockRow(input);
    const cell: KeheStockCell = {
      dcCode: input.dcCode,
      dcName: text(row.dc_name) || input.dcCode,
      upc: input.upc,
      description:
        resolveSkuDisplayName(input.upc, text(row.description) || input.upc, skuNames) ||
        text(row.description) ||
        null,
      flag: classified.flag,
      nearMiss: classified.nearMiss,
      qtyOnHand: input.qtyOnHand,
      qtyOnPo: input.qtyOnPo,
      weeksOnHand: input.weeksOnHand,
      weeksOnPo: input.weeksOnPo,
      combinedWeeks: classified.combinedWeeks,
      qtyOnSalesOrder: input.qtyOnSalesOrder,
      note: classified.note,
    };
    if (classified.nearMiss) nearMisses.push(cell);
    if (classified.flag !== "none") cells.push(cell);
  });
  return { cells, nearMisses, warnings };
}

async function growthSlice(sql: Sql, organizationId: string, region: RegionKey, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const regionSql = storeRegionSql(region, params);
  const healthRows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       rolled AS (
         SELECT a.id,
                COALESCE(NULLIF(btrim(${resolvedCustomerSql()}), ''), '') AS customer_type
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND ${channelThroughPredicate("KEHE")}
           AND o.ship_date IS NOT NULL
           ${regionSql}
         GROUP BY a.id, 2
       )
       SELECT customer_type, COUNT(*)::int AS count
       FROM rolled
       GROUP BY 1
       ORDER BY count DESC, customer_type`,
      params,
    ),
  );
  const types = healthRows.map((row) => ({
    type: text(row.customer_type) || "No type",
    count: num(row.count),
  }));

  const newParams: unknown[] = [organizationId];
  const newRegion = storeRegionSql(region, newParams);
  let dateSql = "";
  if (period.from && period.to) {
    const from = bind(newParams, period.from);
    const to = bind(newParams, period.to);
    dateSql = `AND first_ship >= ${from}::date AND first_ship <= ${to}::date`;
  }
  const newcomers = asRows(
    await sql.query(
      `WITH firsts AS (
         SELECT a.id::text AS id, a.name, MIN(o.ship_date) AS first_ship
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND ${channelThroughPredicate("KEHE")}
           AND o.ship_date IS NOT NULL
           ${newRegion}
         GROUP BY a.id, a.name
       )
       SELECT id, name FROM firsts
       WHERE first_ship IS NOT NULL ${dateSql}
       ORDER BY name
       LIMIT 40`,
      newParams,
    ),
  );

  return {
    newAccounts: newcomers.map((row) => ({ id: text(row.id), name: text(row.name) })),
    health: {
      lifetime: types.reduce((sum, row) => sum + row.count, 0),
      types,
    },
  };
}

async function topKeheRetailers(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
) {
  const [locations, accounts] = await Promise.all([
    keheLeaders(sql, organizationId, region, period, "location"),
    keheLeaders(sql, organizationId, region, period, "account"),
  ]);
  return { locations, accounts };
}

async function keheLeaders(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  grain: "location" | "account",
): Promise<TopAccountRow[]> {
  const params: unknown[] = [organizationId];
  const regionSql = storeRegionSql(region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const rollup = accountRollupKeySql("a");
  const rows = asRows(
    await sql.query(
      grain === "location"
        ? `SELECT
             a.name,
             NULLIF(btrim(a.address), '') AS address,
             NULLIF(btrim(a.region), '') AS state,
             NULLIF(btrim(a.postal_code), '') AS postal_code,
             COALESCE(SUM(o.revenue), 0) AS revenue
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           WHERE o.organization_id = $1
             AND ${channelThroughPredicate("KEHE")}
             AND ${current}
             ${regionSql}
           GROUP BY a.id, a.name, a.address, a.region, a.postal_code
           HAVING COALESCE(SUM(o.revenue), 0) > 0
           ORDER BY revenue DESC, a.name
           LIMIT 40`
        : `SELECT
             COALESCE(NULLIF(btrim(MAX(parent.name)), ''), NULLIF(btrim(MAX(a.chain_name)), ''), MAX(a.name)) AS name,
             COUNT(DISTINCT a.id)::int AS location_count,
             COALESCE(SUM(o.revenue), 0) AS revenue
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           LEFT JOIN accounts parent ON parent.id = a.parent_account_id
           WHERE o.organization_id = $1
             AND ${channelThroughPredicate("KEHE")}
             AND ${current}
             ${regionSql}
           GROUP BY ${rollup}
           HAVING COALESCE(SUM(o.revenue), 0) > 0
           ORDER BY revenue DESC, 1
           LIMIT 40`,
      params,
    ),
  );
  return rows.map((row) => ({
    name: text(row.name) || "Unnamed account",
    city: grain === "location" ? cityFromAccountAddress(text(row.address) || null) : null,
    state: grain === "location" ? text(row.state) || null : null,
    revenue: num(row.revenue),
    skuCount: 0,
    industryType: null,
    locationCount: grain === "location" ? 1 : num(row.location_count),
    postalCode: grain === "location" ? text(row.postal_code) || null : null,
  }));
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
