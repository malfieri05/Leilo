import type { Sql } from "@/lib/db";
import { asRows, num, str } from "@/lib/directory/db-access";
import { lineKeySql } from "@/lib/directory/sku-pods";
import { kehePoOrderSql, kehePoPaidOrCancelledSql } from "@/lib/sources/kehe/po-details";
import type { KehePo, KehePoLine, LineMapping } from "@/lib/supply/kehe-po";

/** The UPC at the end of a KEHE store line name, such as "12 FO KAVA RTD MOSCOW MULE (860003308219)". */
const STORE_LINE_UPC_SQL = `substring(l.line_name from '\\((\\d{11,14})\\)\\s*$')`;

/**
 * KEHE POs dated `since` or later, with each line mapped to a stock report UPC: line name → Master SKU through the SKU
 * crosswalk, then Master SKU → UPC from the KEHE store lines, whose names end with the UPC. 4-pack lines count cans,
 * as on the store lines; the stock report counts packs, so they are divided by 4. Read only.
 */
export async function queryKehePos(sql: Sql, organizationId: string, since: string): Promise<KehePo[]> {
  const [lineRows, changeRows] = await Promise.all([
    sql.query(
      `WITH master_upc AS (
         SELECT DISTINCT ON (master_sku) master_sku, upc
         FROM (
           SELECT cl.master_sku, ${STORE_LINE_UPC_SQL} AS upc, COUNT(*) AS lines
           FROM order_lines l
           JOIN orders o ON o.id = l.order_id
           JOIN sku_crosswalk_lines cl ON cl.organization_id = $1 AND cl.pipeline = l.line_pipeline
            AND cl.name_key = ${lineKeySql("l.line_name")}
           WHERE o.organization_id = $1 AND o.ordering_method = 'KEHE' AND l.line_name ~ '\\(\\d{11,14}\\)\\s*$'
           GROUP BY 1, 2
         ) counted
         ORDER BY master_sku, lines DESC, upc
       )
       SELECT o.hubspot_object_id AS id, o.hubspot_order_name AS name,
              COALESCE(o.report_week, o.ship_date)::text AS po_date, o.pipeline_stage AS stage, o.fulfilled_date::text AS shipped_on,
              o.ship_city, o.ship_state_code, d.note, COALESCE(d.canceled, false) AS canceled,
              l.line_name, COALESCE(l.quantity, 0) AS quantity, cl.master_sku, cl.line_type, r.format, u.upc
       FROM orders o
       LEFT JOIN kehe_po_details d ON d.organization_id = o.organization_id AND d.hubspot_object_id = o.hubspot_object_id
       LEFT JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN sku_crosswalk_lines cl ON cl.organization_id = $1 AND cl.pipeline = l.line_pipeline
        AND cl.name_key = ${lineKeySql("l.line_name")}
       LEFT JOIN sku_crosswalk_skus r ON r.organization_id = $1 AND r.master_sku = cl.master_sku
       LEFT JOIN master_upc u ON u.master_sku = cl.master_sku
       WHERE o.organization_id = $1 AND ${kehePoOrderSql("o")} AND ${kehePoPaidOrCancelledSql("o", "d")}
         AND COALESCE(o.report_week, o.ship_date) >= $2::date
       ORDER BY COALESCE(o.report_week, o.ship_date), o.hubspot_order_name, l.line_name`,
      [organizationId, since],
    ),
    sql.query(
      `SELECT DISTINCT ON (c.hubspot_object_id) c.hubspot_object_id AS id, c.lines
       FROM kehe_po_changes c
       JOIN orders o ON o.organization_id = c.organization_id AND o.hubspot_object_id = c.hubspot_object_id
       WHERE c.organization_id = $1 AND COALESCE(o.report_week, o.ship_date) >= $2::date
       ORDER BY c.hubspot_object_id, c.seen_at`,
      [organizationId, since],
    ),
  ]);
  const firstSeen = new Map<string, Record<string, unknown>>();
  for (const row of asRows(changeRows)) firstSeen.set(str(row.id), (row.lines ?? {}) as Record<string, unknown>);

  const byId = new Map<string, KehePo>();
  const byLine = new Map<
    string,
    { id: string; lineName: string; masterSku: string | null; lineType: string; upc: string | null; quantity: number; perUnit: number }
  >();
  for (const row of asRows(lineRows)) {
    const id = str(row.id);
    let po = byId.get(id);
    if (!po) {
      po = {
        objectId: id,
        name: str(row.name),
        poDate: str(row.po_date),
        stage: str(row.stage) || null,
        canceled: row.canceled === true,
        shippedOn: str(row.shipped_on) || null,
        note: str(row.note) || null,
        shipCity: str(row.ship_city) || null,
        shipState: str(row.ship_state_code) || null,
        lines: [],
      };
      byId.set(id, po);
    }
    const lineName = str(row.line_name);
    if (!lineName) continue;
    // The change log sums quantities by line name, so lines with the same name are added up here too.
    const key = `${id}|${lineName}`;
    const same = byLine.get(key);
    if (same) {
      same.quantity += num(row.quantity);
      continue;
    }
    byLine.set(key, {
      id,
      lineName,
      masterSku: str(row.master_sku) || null,
      lineType: str(row.line_type),
      upc: str(row.upc) || null,
      quantity: num(row.quantity),
      perUnit: str(row.format) === "4-Pack" ? 4 : 1,
    });
  }
  for (const { id, ...line } of byLine.values()) {
    const first = firstSeen.get(id)?.[line.lineName];
    byId.get(id)!.lines.push(kehePoLine({ ...line, firstQuantity: first == null ? null : num(first) }));
  }
  return [...byId.values()];
}

/** One PO line in stock report units, and how it maps. */
export function kehePoLine(input: {
  lineName: string;
  masterSku: string | null;
  lineType: string;
  upc: string | null;
  quantity: number;
  firstQuantity: number | null;
  perUnit: number;
}): KehePoLine {
  let mapping: LineMapping = "upc";
  if (!input.masterSku) mapping = "no-crosswalk";
  else if (/^sample/i.test(input.lineType)) mapping = "sample";
  else if (!input.upc) mapping = "no-upc";
  const units = input.quantity / input.perUnit;
  return {
    lineName: input.lineName,
    masterSku: input.masterSku,
    upc: mapping === "upc" ? input.upc : null,
    units,
    firstUnits: input.firstQuantity == null ? units : input.firstQuantity / input.perUnit,
    mapping,
  };
}
