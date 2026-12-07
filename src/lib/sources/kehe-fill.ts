import type { Sql } from "@/lib/db";
import { KEHE_PIPELINE_ID, KEHE_SHIPPED_STAGE, KEHE_UNFILLED_STAGE } from "@/lib/sources/hubspot-order-map";
import { buildKeheFill, type KeheStoreWeek } from "@/lib/sources/kehe-fill-model";
import { storeRegionSql } from "@/lib/sources/landed-state";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

/** HubSpot `#K-` through orders, including $0 shipped. Not the revenue predicate. */
export function keheFillOrderSql(alias = "o") {
  return `${alias}.source = 'hubspot'
    AND ${alias}.direction = 'through'
    AND ${alias}.ordering_method = 'KEHE'
    AND (${alias}.pipeline_id IS NULL OR ${alias}.pipeline_id = '${KEHE_PIPELINE_ID}')
    AND (${alias}.pipeline_stage IS NULL OR ${alias}.pipeline_stage IN ('${KEHE_SHIPPED_STAGE}', '${KEHE_UNFILLED_STAGE}'))
    AND ${alias}.report_week IS NOT NULL
    AND COALESCE(${alias}.product_ordered, 0) > 0`;
}

export async function loadKeheFill(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  storeId: string | null,
) {
  const params: unknown[] = [organizationId];
  const regionSql = storeRegionSql(region, params);
  const rows = asRows(
    await sql.query(
      `SELECT
         a.id::text AS account_id,
         a.external_id,
         a.name,
         a.industry_type,
         a.owner_name,
         a.region,
         a.parent_account_id::text AS parent_account_id,
         a.chain_name,
         parent.name AS parent_name,
         o.report_week::text AS report_week,
         SUM(o.product_ordered) AS ordered,
         SUM(COALESCE(o.product_shipped, 0)) AS shipped
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       LEFT JOIN accounts parent ON parent.id = a.parent_account_id
       WHERE o.organization_id = $1
         AND ${keheFillOrderSql()}
         ${regionSql}
       GROUP BY a.id, a.external_id, a.name, a.industry_type, a.owner_name, a.region,
                a.parent_account_id, a.chain_name, parent.name, o.report_week`,
      params,
    ),
  );
  return buildKeheFill(rows.map(mapRow), period, today, storeId);
}

function mapRow(row: Record<string, unknown>): KeheStoreWeek {
  return {
    accountId: text(row.account_id),
    externalId: text(row.external_id),
    name: text(row.name) || "Unnamed store",
    industryType: text(row.industry_type) || null,
    ownerName: text(row.owner_name) || null,
    state: text(row.region) || null,
    parentAccountId: text(row.parent_account_id) || null,
    chainName: text(row.chain_name) || null,
    parentName: text(row.parent_name) || null,
    reportWeek: text(row.report_week).slice(0, 10),
    ordered: num(row.ordered),
    shipped: num(row.shipped),
  };
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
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
