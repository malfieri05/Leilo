import { cacheLife, cacheTag } from "next/cache";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { asRows, str } from "@/lib/directory/db-access";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { expectedReportThrough, missingReportDays } from "@/lib/sources/kehe/stock-history";
import { buildDcSupply, type DcSupplyReport, type HistoryRow } from "@/lib/supply/dc-supply";

export type DcSupplyResult =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "ready"; data: DcSupplyReport };

/**
 * KEHE weeks of supply by DC from the stock report history, built once per data version in the shared cache (the
 * daily stock job starts a new version). Days with no report are worked out live, since they depend on the time.
 */
export async function loadDcSupply(now = new Date()): Promise<DcSupplyResult> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    const data = await dataGeneration().then((generation) => cachedDcSupplyFor(generation));
    return { state: "ready", data: { ...data, missingDays: missingReportDays(data.reportDates, expectedReportThrough(now)) } };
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

export async function queryDcSupply(sql: Sql, organizationId: string): Promise<DcSupplyReport> {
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
  return buildDcSupply(history, { sourceFile: str(asRows(fileRows)[0]?.source_file_name) || null });
}

function nullable(value: unknown) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
