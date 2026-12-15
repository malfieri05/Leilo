import { hubspotOverviewChannelSql } from "@/lib/sources/hubspot-sales-segment";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

/** HubSpot company Industry Types that are distributors, not Direct retailers. */
export const DIRECT_DISTRIBUTOR_INDUSTRIES = [
  "Independent Distributor",
  "Mainline Distributor",
  "Regional Distributor",
  "Smoke Shop Cash and Carry/Distributor",
] as const;

const DIRECT_DISTRIBUTOR_KEYS = DIRECT_DISTRIBUTOR_INDUSTRIES.map((value) => value.toLowerCase());

export function isDirectDistributorIndustry(value: string | null | undefined) {
  const trimmed = value?.trim().toLowerCase() ?? "";
  return DIRECT_DISTRIBUTOR_KEYS.includes(trimmed);
}

/** HubSpot company Industry Type wins. Blank HubSpot is Needs a type. */
export function resolvedIndustryType(shopifyIndustry: string | null | undefined, hubspotIndustry: string | null | undefined) {
  const hubspot = hubspotIndustry?.trim() ?? "";
  if (hubspot) return hubspot;
  const shopify = shopifyIndustry?.trim() ?? "";
  return shopify || "Needs a type";
}

/** HubSpot company Type wins when set. A blank HubSpot type can still use the account's own value. */
export function resolvedCustomerType(shopifyType: string | null | undefined, hubspotType: string | null | undefined) {
  const hubspot = hubspotType?.trim() ?? "";
  if (hubspot) return hubspot;
  return shopifyType?.trim() ?? "";
}

/** One HubSpot company per name. Queries bind the organization as `$1`. */
export function hubspotIndustryCte() {
  return `hubspot_industry AS (
    SELECT name_key, hubspot_external_id, industry_type, customer_type, ordering_method
    FROM hubspot_industry_lookup
    WHERE organization_id = $1
    UNION ALL
    SELECT * FROM (
      SELECT DISTINCT ON (lower(btrim(name)))
        lower(btrim(name)) AS name_key,
        external_id AS hubspot_external_id,
        NULLIF(btrim(industry_type), '') AS industry_type,
        NULLIF(btrim(customer_type), '') AS customer_type,
        NULLIF(btrim(ordering_method), '') AS ordering_method
      FROM accounts
      WHERE organization_id = $1
        AND source = 'hubspot'
        AND NOT EXISTS (
          SELECT 1 FROM hubspot_industry_lookup existing
          WHERE existing.organization_id = $1
        )
      ORDER BY lower(btrim(name)), (NULLIF(btrim(industry_type), '') IS NULL), updated_at DESC
    ) live
  )`;
}

export function hubspotIndustryJoin() {
  return `LEFT JOIN hubspot_industry h ON h.name_key = lower(btrim(a.name))`;
}

export function resolvedIndustrySql() {
  return `COALESCE(NULLIF(btrim(h.industry_type), ''), NULLIF(btrim(a.industry_type), ''), '')`;
}

export function resolvedCustomerSql() {
  return `COALESCE(NULLIF(btrim(h.customer_type), ''), NULLIF(btrim(a.customer_type), ''), '')`;
}

/** CRM ordering method; revenue method stays on each Shopify order row. */
export function resolvedOrderingMethodSql() {
  return `COALESCE(NULLIF(btrim(a.ordering_method), ''), NULLIF(btrim(h.ordering_method), ''), '')`;
}

export function distributorIndustryPredicate() {
  const list = DIRECT_DISTRIBUTOR_KEYS.map((value) => `'${value.replace(/'/g, "''")}'`).join(", ");
  return `lower(btrim(${resolvedIndustrySql()})) IN (${list})`;
}

/** HubSpot `#B-` Direct, with distributor industries removed. */
export function directOrderPredicate() {
  return `${hubspotOverviewChannelSql("direct")} AND NOT (${distributorIndustryPredicate()})`;
}

/** Same fold as normalizeHubSpotCompanyName, then hyphens to spaces for Rep Rally. */
const warehouseNameSql = `lower(regexp_replace(regexp_replace(regexp_replace(btrim(a.name), '[[:space:]]+', ' ', 'g'), '[.,;]+$', ''), '-', ' ', 'g'))`;

/** Warehouse invoices stay in Nationwide. California and the Southeast drop the distributor companies. */
export function warehouseAccountSql(region: RegionKey) {
  if (region === "nationwide") return "";
  return `AND ${warehouseNameSql} NOT IN ('kehe distributors, llc', 'kehe distributors llc', 'unfi', 'rep rally', 'reprally')`;
}
