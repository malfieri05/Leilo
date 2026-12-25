import { dataGeneration } from "@/lib/data-generation";
import { loadChannelPods, type ChannelPods } from "@/lib/sources/channel-pods";
import { companyLocationHref, rollupHref } from "@/lib/directory/links";
import { cacheLife, cacheTag } from "next/cache";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { industryTotals, salesSyncedAt, salesTotals, skuCuts } from "@/lib/sources/distributor-through-queries";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { loadKeheFill } from "@/lib/sources/kehe-fill";
import type { KeheFillReport } from "@/lib/sources/kehe-fill-model";
import { classifyKeheStockRow, stockIntegrityWarnings, type StockFlag } from "@/lib/sources/kehe-stock-flags";
import { distributorFlowForChannel, type DistributorFlowRow } from "@/lib/sources/sales-to-through";
import { accountRollupKeySql, accountRootJoinSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { storeRegionSql } from "@/lib/sources/landed-state";
import { invoiceChannelRevenue, invoiceChannelWhere } from "@/lib/sources/invoice-channel";
import { salesToDcTrends } from "@/lib/sources/sales-to-dc-trends";
import {
  cityFromAccountAddress,
  type ProductFamily,
  type RegionKey,
  type ResolvedPeriod,
} from "@/lib/sources/sales-overview-model";
import {
  accountsTrendBuckets,
  accountRegionSql,
  channelCustomerTypeTrend,
  channelOrderingHealth,
  revenueTrendBuckets,
  type HealthSnapshot,
  type RetailerPresenceTrend,
  type TopAccountRow,
} from "@/lib/sources/channel-trends";
import { groupStockHistory, type StockHistorySeries } from "@/lib/sources/kehe-stock-history";
import { driveFileUrl } from "@/lib/sources/google/drive-list";
import { keheStockDriveFolderLink } from "@/lib/sources/kehe/stock-drive-connection";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";
import type { TrendPoint, TrendSeries } from "@/lib/sources/trend-buckets";
import { leaderTotals, withLeaderRunRates, withShares } from "@/lib/sources/leader-shares";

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
  /** Units on hand with zero weeks on hand and zero weeks on PO. */
  noMovement: boolean;
  /** Weeks on Hand equals Quantity On Hand; KEHE's weeks are ignored. */
  dataError: boolean;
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
      throughRevenue: number;
      throughPriorRevenue: number | null;
      skusCarried: number;
      pods: ChannelPods;
      fillRate: number | null;
      dollarsOrdered: number;
      dollarsShipped: number;
      fill: KeheFillReport;
      skus: { sku: string; productName: string; revenue: number; pods: number }[];
      topRetailers: TopAccountRow[];
      accountLeaders: TopAccountRow[];
      families: { family: ProductFamily; revenue: number }[];
      industry: { type: string; accounts: number; revenue: number; share: number }[];
      salesSyncedAt: string | null;
      stockSyncedAt: string | null;
      stockRawUrl: string;
      latestShip: string | null;
      revenueTrend: TrendPoint[];
      accountsTrend: RetailerPresenceTrend;
      salesToByDc: TrendSeries[];
      stockHistory: StockHistorySeries[];
      stock: KeheStockCell[];
      nearMisses: KeheStockCell[];
      warnings: { code: string; message: string }[];
      newAccounts: KeheName[];
      health: HealthSnapshot;
      customerTypes: TrendSeries[];
      distributorFlow: DistributorFlowRow;
    };

type KeheReady = Extract<KeheOverview, { state: "ready" }>;

export type KeheSalesHero = Pick<
  KeheReady,
  | "locations"
  | "accounts"
  | "revenue"
  | "priorRevenue"
  | "throughRevenue"
  | "throughPriorRevenue"
  | "skusCarried"
  | "pods"
  | "fillRate"
  | "dollarsOrdered"
  | "dollarsShipped"
  | "salesSyncedAt"
  | "latestShip"
  | "revenueTrend"
  | "health"
  | "distributorFlow"
>;

export type KeheSalesRest = Pick<
  KeheReady,
  | "skus"
  | "pods"
  | "topRetailers"
  | "accountLeaders"
  | "families"
  | "industry"
  | "revenueTrend"
  | "accountsTrend"
  | "salesToByDc"
  | "customerTypes"
>;

export type KeheSalesBand<T> = { state: "no-database" } | { state: "error"; message: string } | ({ state: "ready" } & T);

export async function loadKeheOverview(
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  storeId: string | null = null,
): Promise<KeheOverview> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return await cachedKeheOverview(region, period, today, storeId);
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

export function loadKeheSalesHero(region: RegionKey, period: ResolvedPeriod, today: string, storeId: string | null = null) {
  return keheBand(() => cachedKeheSalesHero(region, period, today, storeId));
}

export function loadKeheSalesRest(region: RegionKey, period: ResolvedPeriod, today: string) {
  return keheBand(() => cachedKeheSalesRest(region, period, today));
}

function keheBand<T>(load: () => Promise<T>): Promise<KeheSalesBand<T>> {
  if (!hasDatabase() || !getSql()) return Promise.resolve({ state: "no-database" });
  return load()
    .then((data) => ({ state: "ready" as const, ...data }))
    .catch((error: unknown) => ({ state: "error" as const, message: publicError(error) }));
}

async function keheDb() {
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  return { sql, organizationId };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedKeheSalesHero(
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  storeId: string | null,
): Promise<KeheSalesHero> {
  return dataGeneration().then((generation) => cachedKeheSalesHeroFor(generation, region, period, today, storeId));
}

async function cachedKeheSalesHeroFor(
  generation: number,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  storeId: string | null,
): Promise<KeheSalesHero> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await keheDb();
  const trendScope = keheScope(organizationId, region);
  const salesToScope = keheSalesToScope(organizationId, region);
  const [pods, sales, salesTo, fill, salesSync, distributorFlow, revenueTrend, health] = await Promise.all([
    loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "kehe", partner: null }),
    salesTotals(sql, organizationId, "kehe", region, period),
    invoiceChannelRevenue(sql, organizationId, "KEHE", region, period),
    loadKeheFill(sql, organizationId, region, period, today, storeId),
    salesSyncedAt(sql, organizationId, "kehe"),
    distributorFlowForChannel(sql, organizationId, "KEHE", region, period),
    revenueTrendBuckets(sql, salesToScope, period, today),
    channelOrderingHealth(sql, trendScope, period, today, region, "KEHE"),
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
    fillRate: fill.period.fill,
    dollarsOrdered: fill.period.ordered,
    dollarsShipped: fill.period.shipped,
    salesSyncedAt: salesSync,
    latestShip: sales.latestShip,
    revenueTrend,
    health,
    distributorFlow,
  };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedKeheSalesRest(region: RegionKey, period: ResolvedPeriod, today: string): Promise<KeheSalesRest> {
  return dataGeneration().then((generation) => cachedKeheSalesRestFor(generation, region, period, today));
}

async function cachedKeheSalesRestFor(generation: number, region: RegionKey, period: ResolvedPeriod, today: string): Promise<KeheSalesRest> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const { sql, organizationId } = await keheDb();
  const trendScope = keheScope(organizationId, region);
  const podsLoad = loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "kehe", partner: null });
  const totalsLoad = leaderTotals(sql, organizationId, region, period, today, "period");
  const [cuts, industry, skuNames, topRetailers, revenueTrend, accountsTrend, salesToByDc, customerTypes] = await Promise.all([
    skuCuts(sql, organizationId, "kehe", region, period),
    industryTotals(sql, organizationId, "kehe", region, period),
    loadSkuDisplayMap(sql, organizationId),
    topKeheRetailers(sql, organizationId, region, period),
    revenueTrendBuckets(sql, trendScope, period, today),
    accountsTrendBuckets(sql, trendScope, period, today),
    salesToDcTrends(sql, organizationId, "KEHE", region, period, today),
    channelCustomerTypeTrend(sql, organizationId, region, "KEHE", period, today),
  ]);
  return {
    skus: cuts.skus.map((row) => ({
      sku: row.sku,
      productName: resolveSkuDisplayName(row.sku, row.title, skuNames),
      revenue: row.revenue,
      pods: row.pods,
    })),
    pods: await podsLoad,
    topRetailers: withShares(topRetailers.locations, "kehe", await totalsLoad),
    accountLeaders: await withLeaderRunRates(sql, organizationId, region, "kehe", period, today, withShares(topRetailers.accounts, "kehe", await totalsLoad)),
    families: cuts.families,
    industry,
    revenueTrend,
    accountsTrend,
    salesToByDc,
    customerTypes,
  };
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedKeheOverview(
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  storeId: string | null,
): Promise<Extract<KeheOverview, { state: "ready" }>> {
  return dataGeneration().then((generation) => cachedKeheOverviewFor(generation, region, period, today, storeId));
}

async function cachedKeheOverviewFor(
  generation: number,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  storeId: string | null,
): Promise<Extract<KeheOverview, { state: "ready" }>> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
    const trendScope = keheScope(organizationId, region);
    const [pods, sales, cuts, fill, industry, salesSync, stockSync, stockRawUrl, stockPair, growth, distributorFlow, skuNames, topRetailers, revenueTrend, accountsTrend, salesToByDc, historyRows, health, customerTypes] =
      await Promise.all([
      loadChannelPods(sql, organizationId, { region, from: period.from, to: period.to, channel: "kehe", partner: null }),
      salesTotals(sql, organizationId, "kehe", region, period),
      skuCuts(sql, organizationId, "kehe", region, period),
      loadKeheFill(sql, organizationId, region, period, today, storeId),
      industryTotals(sql, organizationId, "kehe", region, period),
      salesSyncedAt(sql, organizationId, "kehe"),
      stockSyncedAt(sql, organizationId),
      latestStockRawUrl(sql, organizationId),
      latestStockPair(sql, organizationId),
      growthSlice(sql, organizationId, region, period),
      distributorFlowForChannel(sql, organizationId, "KEHE", region, period),
      loadSkuDisplayMap(sql, organizationId),
      topKeheRetailers(sql, organizationId, region, period),
      revenueTrendBuckets(sql, trendScope, period, today),
      accountsTrendBuckets(sql, trendScope, period, today),
      salesToDcTrends(sql, organizationId, "KEHE", region, period, today),
      stockHistoryRows(sql, organizationId),
      channelOrderingHealth(sql, trendScope, period, today, region, "KEHE"),
      channelCustomerTypeTrend(sql, organizationId, region, "KEHE", period, today),
    ]);

    const stockView = decorateStock(stockPair.current, stockPair.prior, skuNames);
    return {
      state: "ready",
      locations: sales.locations,
      accounts: sales.accounts,
      revenue: sales.revenue,
      priorRevenue: period.compareFrom ? sales.priorRevenue : null,
      throughRevenue: sales.revenue,
      throughPriorRevenue: period.compareFrom ? sales.priorRevenue : null,
      skusCarried: sales.skus,
      pods,
      fillRate: fill.period.fill,
      dollarsOrdered: fill.period.ordered,
      dollarsShipped: fill.period.shipped,
      fill,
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
      stockRawUrl,
      latestShip: sales.latestShip,
      revenueTrend,
      accountsTrend,
      salesToByDc,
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
      health,
      customerTypes,
      distributorFlow,
    };
}

export { keheFillOrderSql } from "@/lib/sources/kehe-fill";

function keheSalesToScope(organizationId: string, region: RegionKey) {
  const params: unknown[] = [organizationId];
  return { params, whereSql: invoiceChannelWhere("KEHE", region, params) };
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

async function latestStockRawUrl(sql: Sql, organizationId: string) {
  const row = first(
    await sql.query(
      `SELECT payload->>'fileId' AS file_id
       FROM raw_payloads
       WHERE organization_id = $1
         AND source = 'kehe'
         AND partner = 'stock-status'
         AND payload ? 'fileId'
       ORDER BY received_at DESC
       LIMIT 1`,
      [organizationId],
    ),
  );
  const fileId = text(row.file_id);
  return fileId ? driveFileUrl(fileId) : keheStockDriveFolderLink();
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
       LIMIT 1`,
      [organizationId],
    ),
  );
  const current = await stockRowsForRun(sql, organizationId, text(runs[0]?.sync_run_id));
  const prior: Record<string, unknown>[] = [];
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
      noMovement: classified.noMovement,
      dataError: classified.dataError,
      note: classified.note,
    };
    if (classified.nearMiss) nearMisses.push(cell);
    cells.push(cell);
  });
  return { cells, nearMisses, warnings };
}

async function growthSlice(sql: Sql, organizationId: string, region: RegionKey, period: ResolvedPeriod) {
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
             a.id::text AS id,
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
        : `WITH ${accountRootsCte()}
       SELECT
             ${rollup} AS rollup_key,
             COALESCE(NULLIF(btrim(MAX(parent.name)), ''), NULLIF(btrim(MAX(a.chain_name)), ''), MAX(a.name)) AS name,
             COUNT(DISTINCT a.id)::int AS location_count,
             COALESCE(SUM(o.revenue), 0) AS revenue
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           ${accountRootJoinSql("a")}
           WHERE o.organization_id = $1
             AND ${channelThroughPredicate("KEHE")}
             AND ${current}
             ${regionSql}
           GROUP BY ${rollup}
           HAVING COALESCE(SUM(o.revenue), 0) > 0
           ORDER BY revenue DESC, 2
           LIMIT 40`,
      params,
    ),
  );
  return rows.map((row) => ({
    key: grain === "location" ? text(row.id) : text(row.rollup_key),
    name: text(row.name) || "Unnamed account",
    href: grain === "location" ? companyLocationHref(text(row.id)) : rollupHref(text(row.rollup_key)),
    city: grain === "location" ? cityFromAccountAddress(text(row.address) || null) : null,
    state: grain === "location" ? text(row.state) || null : null,
    revenue: num(row.revenue),
    canPods: 0,
    mixPods: 0,
    extractPods: 0,
    flakesPods: 0,
    cansUnreported: false,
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
