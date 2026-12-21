import type { Sql } from "@/lib/db";
import { skuRole, splitPodFlavors } from "@/lib/directory/sku-pods";
import { GOOGLE_SCOPE, googleAccessToken, readServiceAccount } from "@/lib/sources/google/service-account";

/**
 * Weston's SKU crosswalk Google Sheet ("HubSpot Order Pipeline SKU Mapping") is the source of truth for which Master
 * SKU each HubSpot line item name is. The directory maps `order_lines.line_name` through it. The sheet is only read.
 *
 * Tabs: "SKU Crosswalk" (one row per Master SKU), "KEHE & DSD Line Items" and "Order Pipeline Line Items" (one row
 * per line item name). The line tabs win when a name also appears in a crosswalk cell.
 */
export const SKU_CROSSWALK_SHEET_ENV = "GOOGLE_SHEET_SKU_CROSSWALK_ID";

export const CROSSWALK_TABS = {
  crosswalk: "SKU Crosswalk",
  keheDsd: "KEHE & DSD Line Items",
  orderPipeline: "Order Pipeline Line Items",
} as const;

export const ORDER_PIPELINE = "Order Pipeline";
export const KEHE_PIPELINE = "KEHE Orders";
export const DSD_PIPELINE = "DSD to Retailer Orders";

export type CrosswalkSku = {
  masterSku: string;
  productType: string;
  flavor: string;
  format: string;
  podFlavors: string[];
  podType: string;
  status: string;
  position: number;
};
export type CrosswalkLine = { pipeline: string; nameKey: string; lineName: string; masterSku: string; lineType: string };
export type SkuCrosswalk = { skus: CrosswalkSku[]; lines: CrosswalkLine[]; conflicts: string[] };

export function skuCrosswalkConfigured() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() && process.env[SKU_CROSSWALK_SHEET_ENV]?.trim());
}

/** Lowercase and trimmed with single spaces, the same key ingest uses for HubSpot names. */
export function lineNameKey(name: string) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function isBlank(value: string) {
  const text = value.trim();
  return !text || text === "—" || text === "-";
}

function headerIndex(header: string[], name: string) {
  const index = header.findIndex((cell) => cell.trim().toLowerCase() === name.toLowerCase());
  if (index < 0) throw new Error(`The SKU crosswalk sheet has no "${name}" column.`);
  return index;
}

export function parseSkuCrosswalk(tabs: { crosswalk: string[][]; keheDsd: string[][]; orderPipeline: string[][] }): SkuCrosswalk {
  const cell = (row: string[], index: number) => String(row[index] ?? "").trim();
  const skus: CrosswalkSku[] = [];
  const lines = new Map<string, CrosswalkLine>();
  const conflicts: string[] = [];
  const add = (line: Omit<CrosswalkLine, "nameKey">, fromTab: boolean) => {
    if (isBlank(line.lineName) || isBlank(line.masterSku)) return;
    const nameKey = lineNameKey(line.lineName);
    const key = `${line.pipeline}|${nameKey}`;
    const existing = lines.get(key);
    if (existing) {
      if (existing.masterSku !== line.masterSku) {
        conflicts.push(`${line.pipeline}: "${line.lineName}" is ${existing.masterSku} on its tab but ${line.masterSku} in the crosswalk.`);
      }
      if (!fromTab) return;
    }
    lines.set(key, { ...line, nameKey });
  };

  const [opHeader = [], ...opRows] = tabs.orderPipeline;
  const op = {
    name: headerIndex(opHeader, "Line item name"),
    sku: headerIndex(opHeader, "Master SKU"),
    type: headerIndex(opHeader, "Line type"),
  };
  for (const row of opRows) {
    add({ pipeline: ORDER_PIPELINE, lineName: cell(row, op.name), masterSku: cell(row, op.sku), lineType: cell(row, op.type) }, true);
  }

  const [kdHeader = [], ...kdRows] = tabs.keheDsd;
  const kd = {
    pipeline: headerIndex(kdHeader, "Pipeline"),
    name: headerIndex(kdHeader, "Line item name"),
    sku: headerIndex(kdHeader, "Master SKU"),
  };
  for (const row of kdRows) {
    add({ pipeline: cell(row, kd.pipeline), lineName: cell(row, kd.name), masterSku: cell(row, kd.sku), lineType: "Product (paid)" }, true);
  }

  const [cwHeader = [], ...cwRows] = tabs.crosswalk;
  const cw = {
    sku: headerIndex(cwHeader, "Master SKU"),
    productType: headerIndex(cwHeader, "Product Type"),
    flavor: headerIndex(cwHeader, "Flavor"),
    format: headerIndex(cwHeader, "Format"),
    kehe: headerIndex(cwHeader, "KEHE Orders line item"),
    dsd: headerIndex(cwHeader, "DSD to Retailer Orders line item"),
    paid: headerIndex(cwHeader, "Order Pipeline line items (paid)"),
    sample: headerIndex(cwHeader, "Order Pipeline line items ($0 samples)"),
    podFlavors: headerIndex(cwHeader, "POD flavors"),
    podType: headerIndex(cwHeader, "POD type"),
    status: headerIndex(cwHeader, "Status"),
  };
  cwRows.forEach((row, position) => {
    const masterSku = cell(row, cw.sku);
    if (isBlank(masterSku)) return;
    skus.push({
      masterSku,
      productType: cell(row, cw.productType),
      flavor: cell(row, cw.flavor),
      format: cell(row, cw.format),
      podFlavors: splitPodFlavors(cell(row, cw.podFlavors)),
      podType: cell(row, cw.podType),
      status: cell(row, cw.status),
      position,
    });
    const names = (index: number) => cell(row, index).split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
    for (const name of names(cw.kehe)) add({ pipeline: KEHE_PIPELINE, lineName: name, masterSku, lineType: "Product (paid)" }, false);
    for (const name of names(cw.dsd)) add({ pipeline: DSD_PIPELINE, lineName: name, masterSku, lineType: "Product (paid)" }, false);
    for (const name of names(cw.paid)) add({ pipeline: ORDER_PIPELINE, lineName: name, masterSku, lineType: "Product (paid)" }, false);
    for (const name of names(cw.sample)) add({ pipeline: ORDER_PIPELINE, lineName: name, masterSku, lineType: "Sample ($0)" }, false);
  });

  return { skus, lines: [...lines.values()], conflicts };
}

async function readTab(token: string, sheetId: string, tab: string) {
  const range = `'${tab.replace(/'/g, "''")}'!A1:AZ`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(range)}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 403 || response.status === 404) {
    throw new Error(`The SKU crosswalk tab "${tab}" could not be read (${response.status}). Share the sheet with the service account.`);
  }
  if (!response.ok) throw new Error(`The SKU crosswalk tab "${tab}" request failed (${response.status}).`);
  const body = (await response.json()) as { values?: string[][] };
  return body.values ?? [];
}

export async function readSkuCrosswalkSheet(): Promise<SkuCrosswalk> {
  const sheetId = process.env[SKU_CROSSWALK_SHEET_ENV]?.trim() ?? "";
  if (!sheetId) throw new Error(`${SKU_CROSSWALK_SHEET_ENV} is not set.`);
  const token = await googleAccessToken(readServiceAccount(), [GOOGLE_SCOPE.sheets]);
  const [crosswalk, keheDsd, orderPipeline] = await Promise.all([
    readTab(token, sheetId, CROSSWALK_TABS.crosswalk),
    readTab(token, sheetId, CROSSWALK_TABS.keheDsd),
    readTab(token, sheetId, CROSSWALK_TABS.orderPipeline),
  ]);
  return parseSkuCrosswalk({ crosswalk, keheDsd, orderPipeline });
}

/** Replaces the stored crosswalk with the sheet's current rows. Does nothing when the sheet is not configured. */
export async function syncSkuCrosswalk(sql: Sql, organizationId: string): Promise<string> {
  if (!skuCrosswalkConfigured()) return "";
  const sheet = await readSkuCrosswalkSheet();
  if (!sheet.skus.length || !sheet.lines.length) throw new Error("The SKU crosswalk sheet returned no rows, so the stored copy was kept.");
  await sql.transaction([
    sql.query(`DELETE FROM sku_crosswalk_skus WHERE organization_id = $1`, [organizationId]),
    sql.query(`DELETE FROM sku_crosswalk_lines WHERE organization_id = $1`, [organizationId]),
    sql.query(
      `INSERT INTO sku_crosswalk_skus (
         organization_id, master_sku, product_type, flavor, format, position, pod_flavors, pod_type, status,
         format_label, other_type, unreported_cans, upsell
       )
       SELECT $1, v.master_sku, v.product_type, v.flavor, v.format, v.position,
              ARRAY(SELECT jsonb_array_elements_text(v.pod_flavors)), v.pod_type, v.status,
              v.format_label, v.other_type, v.unreported_cans, v.upsell
       FROM jsonb_to_recordset($2::jsonb) AS v(
         master_sku text, product_type text, flavor text, format text, position int, pod_flavors jsonb, pod_type text,
         status text, format_label text, other_type text, unreported_cans boolean, upsell boolean
       )
       ON CONFLICT (organization_id, master_sku) DO NOTHING`,
      [
        organizationId,
        JSON.stringify(
          sheet.skus.map((sku) => {
            const role = skuRole(sku);
            return {
              master_sku: sku.masterSku,
              product_type: sku.productType,
              flavor: sku.flavor,
              format: sku.format,
              position: sku.position,
              pod_flavors: role.podFlavors,
              pod_type: role.podType,
              status: sku.status,
              format_label: role.format,
              other_type: role.otherType,
              unreported_cans: role.unreportedCans,
              upsell: role.upsell,
            };
          }),
        ),
      ],
    ),
    sql.query(
      `INSERT INTO sku_crosswalk_lines (organization_id, pipeline, name_key, line_name, master_sku, line_type)
       SELECT $1, v.pipeline, v.name_key, v.line_name, v.master_sku, v.line_type
       FROM jsonb_to_recordset($2::jsonb) AS v(pipeline text, name_key text, line_name text, master_sku text, line_type text)`,
      [
        organizationId,
        JSON.stringify(
          sheet.lines.map((line) => ({
            pipeline: line.pipeline,
            name_key: line.nameKey,
            line_name: line.lineName,
            master_sku: line.masterSku,
            line_type: line.lineType,
          })),
        ),
      ],
    ),
  ]);
  const conflicts = sheet.conflicts.length ? ` ${sheet.conflicts.length} names disagree between a tab and the crosswalk; the tab was used.` : "";
  return `SKU crosswalk: ${sheet.skus.length} Master SKUs and ${sheet.lines.length} line item names.${conflicts}`;
}
