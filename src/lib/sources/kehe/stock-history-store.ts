import type { Sql } from "@/lib/db";
import type { StockHistoryReport } from "@/lib/sources/kehe/stock-history";

/** Drive file IDs already saved, so the daily job reads only new reports. */
export async function savedStockFileIds(sql: Sql, organizationId: string): Promise<Set<string>> {
  const rows = (await sql.query(
    `SELECT DISTINCT source_file_id FROM kehe_stock_history WHERE organization_id = $1`,
    [organizationId],
  )) as { source_file_id: string }[];
  return new Set(rows.map((row) => row.source_file_id));
}

/** Report dates saved so far, oldest first. */
export async function savedStockReportDates(sql: Sql, organizationId: string): Promise<string[]> {
  const rows = (await sql.query(
    `SELECT DISTINCT report_date::text AS day FROM kehe_stock_history WHERE organization_id = $1 ORDER BY 1`,
    [organizationId],
  )) as { day: string }[];
  return rows.map((row) => row.day);
}

/**
 * Adds one report. "duplicate" when a report with the same KeHE timestamp is already saved (the same pull under another
 * file name). All rows go in one statement, so a report is saved whole or not at all. Never updates or deletes rows.
 */
export async function saveStockReport(
  sql: Sql,
  organizationId: string,
  report: StockHistoryReport,
  file: { id: string; name: string },
): Promise<"saved" | "duplicate"> {
  const existing = (await sql.query(
    `SELECT 1 FROM kehe_stock_history WHERE organization_id = $1 AND kehe_timestamp = $2::timestamp LIMIT 1`,
    [organizationId, report.keheTimestamp],
  )) as unknown[];
  if (existing.length > 0) return "duplicate";
  const params: unknown[] = [organizationId, report.keheTimestamp, report.reportDate, file.id, file.name];
  const values = report.rows.map((row) => {
    const base = params.length;
    params.push(
      row.dcCode,
      row.dcName,
      row.rowKind,
      row.upc,
      row.description,
      row.vendorCasePack,
      row.qtyOnHand,
      row.qtyOnPo,
      row.weeksOnHand,
      row.weeksOnPo,
      row.qtyOnSalesOrder,
    );
    const slots = Array.from({ length: 11 }, (_, index) => `$${base + index + 1}`);
    return `($1, $2::timestamp, $3::date, ${slots.join(", ")}, $4, $5)`;
  });
  await sql.query(
    `INSERT INTO kehe_stock_history (
       organization_id, kehe_timestamp, report_date,
       dc_code, dc_name, row_kind, upc, description, vendor_case_pack,
       qty_on_hand, qty_on_po, weeks_on_hand, weeks_on_po, qty_on_sales_order,
       source_file_id, source_file_name
     ) VALUES ${values.join(",\n")}
     ON CONFLICT DO NOTHING`,
    params,
  );
  return "saved";
}
