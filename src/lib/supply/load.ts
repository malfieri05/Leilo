import { lineKeySql } from "@/lib/directory/sku-pods";
import { cacheLife, cacheTag } from "next/cache";
import { ACTIVE_STATUS, POD_TYPES } from "@/config/sku-pods";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { asRows, dateOnly, num, str } from "@/lib/directory/db-access";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { addDays } from "@/lib/sources/sales-overview-model";
import { stockFileDate, supplyRows, SUPPLY_WEEKS, type SupplyInput, type SupplySnapshot } from "@/lib/supply/model";

export type SupplyResult =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "ready"; data: SupplySnapshot };

/** KEHE weeks of supply as of `today` (Pacific), built once per data version in the shared cache. */
export async function loadWeeksOfSupply(today: string): Promise<SupplyResult> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return { state: "ready", data: await dataGeneration().then((generation) => cachedSupplyFor(generation, today)) };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function cachedSupplyFor(generation: number, today: string) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  return querySupply(sql, await leiloOrganizationId(sql), today);
}

/** The UPC at the end of a KEHE line name, such as "12 FO KAVA RTD MOSCOW MULE (860003308219)". */
const LINE_UPC_SQL = `substring(l.line_name from '\\((\\d{11,14})\\)\\s*$')`;

export async function querySupply(sql: Sql, organizationId: string, today: string): Promise<SupplySnapshot> {
  const [stockRows, fileRows, throughRows, sheetRows] = await Promise.all([
    sql.query(
      `WITH latest AS (
         SELECT sync_run_id FROM kehe_inventory_snapshots
         WHERE organization_id = $1
         GROUP BY sync_run_id
         ORDER BY MAX(captured_at) DESC
         LIMIT 1
       )
       SELECT btrim(s.upc) AS upc, MAX(s.description) AS description,
              COUNT(DISTINCT s.dc_code) AS warehouses,
              COUNT(DISTINCT s.dc_code) FILTER (WHERE COALESCE(s.qty_on_hand, 0) > 0) AS with_stock,
              SUM(COALESCE(s.qty_on_hand, 0)) AS on_hand,
              MAX(s.captured_at)::date::text AS captured
       FROM kehe_inventory_snapshots s
       JOIN latest ON latest.sync_run_id = s.sync_run_id
       WHERE s.organization_id = $1 AND s.row_kind = 'sku' AND btrim(s.upc) <> ''
       GROUP BY 1`,
      [organizationId],
    ),
    sql.query(
      `SELECT payload->>'fileName' AS file_name
       FROM raw_payloads
       WHERE organization_id = $1 AND source = 'kehe' AND partner = 'stock-status' AND payload ? 'fileId'
       ORDER BY received_at DESC
       LIMIT 1`,
      [organizationId],
    ),
    sql.query(
      `SELECT MAX(o.ship_date)::text AS through
       FROM orders o
       WHERE o.organization_id = $1 AND ${channelThroughPredicate("KEHE")} AND o.ship_date <= $2::date`,
      [organizationId, today],
    ),
    // The crosswalk sheet's SKU for each UPC in a KEHE line name, for UPCs with no sale in the last year.
    sql.query(
      `SELECT substring(cl.name_key from '\\((\\d{11,14})\\)\\s*$') AS upc,
              MIN(r.master_sku) AS master_sku, MIN(r.status) AS status, MIN(r.flavor) AS flavor,
              MIN(r.pod_type) AS pod_type, BOOL_OR(r.format = '4-Pack') AS four_pack
       FROM sku_crosswalk_lines cl
       JOIN sku_crosswalk_skus r ON r.organization_id = cl.organization_id AND r.master_sku = cl.master_sku
       WHERE cl.organization_id = $1 AND cl.name_key ~ '\\(\\d{11,14}\\)\\s*$' AND cl.line_type NOT ILIKE 'sample%'
       GROUP BY 1`,
      [organizationId],
    ),
  ]);

  const through = str(asRows(throughRows)[0]?.through) || null;
  const from = through ? addDays(through, -7 * SUPPLY_WEEKS) : null;
  // Paid KEHE store lines with a UPC in the name, mapped through the crosswalk. Samples and $0 lines never count.
  // 4-pack lines count cans; the stock report counts packs, so they are divided by 4.
  // Grouped by line name first, so the crosswalk match runs once per name. A year of lines is enough to name each
  // UPC's SKU; only the SUPPLY_WEEKS window counts toward units.
  const shipped = asRows(
    await sql.query(
      `WITH named AS (
         SELECT l.line_name, l.line_pipeline,
                COALESCE(SUM(COALESCE(l.quantity, 0)) FILTER (WHERE o.ship_date > $2::date AND o.ship_date <= $3::date), 0) AS qty
         FROM orders o
         JOIN order_lines l ON l.order_id = o.id
         WHERE o.organization_id = $1 AND ${channelThroughPredicate("KEHE")}
           AND o.ship_date > $3::date - 365
           AND COALESCE(l.revenue, 0) > 0
           AND l.line_name LIKE '%(%)%'
         GROUP BY 1, 2
       )
       SELECT ${LINE_UPC_SQL} AS upc,
              MIN(r.master_sku) AS master_sku, MIN(r.status) AS status, MIN(r.flavor) AS flavor,
              MIN(r.pod_type) AS pod_type, BOOL_OR(r.format = '4-Pack') AS four_pack,
              SUM(CASE WHEN r.format = '4-Pack' THEN l.qty / 4.0 ELSE l.qty END) AS units
       FROM named l
       JOIN sku_crosswalk_lines cl ON cl.organization_id = $1 AND cl.pipeline = l.line_pipeline
        AND cl.name_key = ${lineKeySql("l.line_name")}
       JOIN sku_crosswalk_skus r ON r.organization_id = $1 AND r.master_sku = cl.master_sku
       WHERE cl.line_type NOT ILIKE 'sample%'
         AND ${LINE_UPC_SQL} IS NOT NULL
       GROUP BY 1`,
      [organizationId, from ?? today, through ?? today],
    ),
  );
  const byUpc = new Map(shipped.map((row) => [str(row.upc), row]));
  const sheet = new Map(asRows(sheetRows).map((row) => [str(row.upc), row]));

  const stock = asRows(stockRows);
  const inputs: SupplyInput[] = [];
  const skipped: SupplySnapshot["skipped"] = [];
  for (const row of stock) {
    const upc = str(row.upc);
    const sold = byUpc.get(upc);
    const sale = sold ?? sheet.get(upc);
    // A UPC the sheet does not name stays in, under KEHE's description.
    const status = sale ? str(sale.status) : ACTIVE_STATUS;
    const description = str(row.description) || upc;
    if (status !== ACTIVE_STATUS) {
      skipped.push({ upc, description, status });
      continue;
    }
    const podType = sale ? str(sale.pod_type) : "";
    inputs.push({
      upc,
      description,
      masterSku: sale ? str(sale.master_sku) || null : null,
      flavor: sale ? str(sale.flavor) || null : null,
      kind: podType === POD_TYPES.can ? "can" : podType === POD_TYPES.drinkMix ? "powder" : null,
      fourPack: sale ? sale.four_pack === true : /\b4PK\b/i.test(description),
      warehouses: num(row.warehouses),
      warehousesWithStock: num(row.with_stock),
      onHand: num(row.on_hand),
      unitsShipped: sold ? num(sold.units) : 0,
    });
  }

  const fileName = str(asRows(fileRows)[0]?.file_name) || null;
  const captured = dateOnly(stock[0]?.captured);
  return {
    stockDate: stockFileDate(fileName) ?? captured ?? null,
    stockFile: fileName,
    salesFrom: from,
    salesThrough: through,
    rows: supplyRows(inputs),
    skipped,
  };
}
