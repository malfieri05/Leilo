import { lineKeySql } from "@/lib/directory/sku-pods";
import { cacheLife, cacheTag } from "next/cache";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { asRows, num, str } from "@/lib/directory/db-access";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { expectedReportThrough, missingReportDays } from "@/lib/sources/kehe/stock-history";
import { buildDcSupply, withToday, type DcSupplyReport, type HistoryRow } from "@/lib/supply/dc-supply";
import { todayIso } from "@/lib/sources/sales-overview-model";
import { methodCheck, type MethodCheck, type ShippedWeek } from "@/lib/supply/method-check";
import { KEHE_PO_SEED_WINDOW_DAYS } from "@/config/kehe-po";
import { queryKehePos } from "@/lib/supply/kehe-po-load";
import { matchAll } from "@/lib/supply/kehe-po-match";

/** The DC × SKU report and the network method check. */
export type DcSupplyData = DcSupplyReport & { methodCheck: MethodCheck };

export type DcSupplyResult =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "ready"; data: DcSupplyData };

/**
 * KEHE weeks of supply by DC from the stock report history, built once per data version in the shared cache (the
 * daily stock job starts a new version). Days with no report are worked out live, since they depend on the time.
 */
export async function loadDcSupply(now = new Date()): Promise<DcSupplyResult> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const data = await dataGeneration().then((generation) => cachedDcSupplyFor(generation));
    const live = withToday(data, todayIso(now));
    return { state: "ready", data: { ...live, missingDays: missingReportDays(data.reportDates, expectedReportThrough(now)) } };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function cachedDcSupplyFor(generation: number) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  void generation;
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  return queryDcSupply(sql, await leiloOrganizationId(sql));
}

/** The UPC at the end of a KEHE line name, such as "12 FO KAVA RTD MOSCOW MULE (860003308219)". */
const LINE_UPC_SQL = `substring(l.line_name from '\\((\\d{11,14})\\)\\s*$')`;

export async function queryDcSupply(sql: Sql, organizationId: string): Promise<DcSupplyData> {
  const [historyRows, fileRows] = await Promise.all([
    sql.query(
      `SELECT kehe_timestamp::text AS kehe_timestamp, report_date::text AS report_date, dc_code, dc_name, row_kind,
              upc, description, qty_on_hand, qty_on_po, weeks_on_hand, weeks_on_po, qty_on_sales_order
       FROM kehe_stock_history
       WHERE organization_id = $1
       ORDER BY kehe_timestamp, dc_code, upc`,
      [organizationId],
    ),
    sql.query(
      `SELECT source_file_name FROM kehe_stock_history
       WHERE organization_id = $1 ORDER BY kehe_timestamp DESC LIMIT 1`,
      [organizationId],
    ),
  ]);
  const history: HistoryRow[] = asRows(historyRows).map((row) => ({
    keheTimestamp: str(row.kehe_timestamp).replace(" ", "T"),
    reportDate: str(row.report_date),
    dcCode: str(row.dc_code),
    dcName: str(row.dc_name),
    rowKind: str(row.row_kind) === "subtotal" ? "subtotal" : "sku",
    upc: str(row.upc),
    description: str(row.description) || null,
    qtyOnHand: nullable(row.qty_on_hand),
    qtyOnPo: nullable(row.qty_on_po),
    weeksOnHand: nullable(row.weeks_on_hand),
    weeksOnPo: nullable(row.weeks_on_po),
    qtyOnSalesOrder: nullable(row.qty_on_sales_order),
  }));
  const from = history[0]?.reportDate ?? null;
  const [shipped, pos] = from
    ? await Promise.all([shippedWeeks(sql, organizationId, from), queryKehePos(sql, organizationId, poSince(from))])
    : [[], []];
  const matches = matchAll(history, pos);
  const report = buildDcSupply(history, { sourceFile: str(asRows(fileRows)[0]?.source_file_name) || null, matches, pos });
  return { ...report, methodCheck: methodCheck(history, shipped, report.rows, matches) };
}

/**
 * KEHE units shipped to stores per UPC and sales week from the week before the first stock report on: paid KEHE store
 * lines with a UPC in the name, mapped through the crosswalk. Samples and $0 lines never count. 4-pack lines count cans;
 * the stock report counts packs, so they are divided by 4 (as on Weeks of supply).
 */
async function shippedWeeks(sql: Sql, organizationId: string, from: string): Promise<ShippedWeek[]> {
  const rows = asRows(
    await sql.query(
      `WITH named AS (
         SELECT l.line_name, l.line_pipeline, o.ship_date::text AS week_ending, SUM(COALESCE(l.quantity, 0)) AS qty
         FROM orders o
         JOIN order_lines l ON l.order_id = o.id
         WHERE o.organization_id = $1 AND ${channelThroughPredicate("KEHE")}
           AND o.ship_date >= $2::date - 7
           AND COALESCE(l.revenue, 0) > 0
           AND l.line_name LIKE '%(%)%'
         GROUP BY 1, 2, 3
       )
       SELECT ${LINE_UPC_SQL} AS upc, l.week_ending,
              SUM(CASE WHEN r.format = '4-Pack' THEN l.qty / 4.0 ELSE l.qty END) AS units
       FROM named l
       JOIN sku_crosswalk_lines cl ON cl.organization_id = $1 AND cl.pipeline = l.line_pipeline
        AND cl.name_key = ${lineKeySql("l.line_name")}
       JOIN sku_crosswalk_skus r ON r.organization_id = $1 AND r.master_sku = cl.master_sku
       WHERE cl.line_type NOT ILIKE 'sample%'
         AND ${LINE_UPC_SQL} IS NOT NULL
       GROUP BY 1, 2`,
      [organizationId, from],
    ),
  );
  return rows.map((row) => ({ upc: str(row.upc), weekEnding: str(row.week_ending), units: num(row.units) }));
}

/** POs that can still be on order at the first stock report: the seed window and a month more. */
function poSince(firstReport: string) {
  return new Date(Date.parse(`${firstReport}T00:00:00Z`) - (KEHE_PO_SEED_WINDOW_DAYS + 30) * 86_400_000).toISOString().slice(0, 10);
}

function nullable(value: unknown) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
