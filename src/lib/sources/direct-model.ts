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

/** HubSpot company Industry Type wins. Shopify is the fallback when HubSpot is blank. */
export function resolvedIndustryType(shopifyIndustry: string | null | undefined, hubspotIndustry: string | null | undefined) {
  const hubspot = hubspotIndustry?.trim() ?? "";
  if (hubspot) return hubspot;
  const shopify = shopifyIndustry?.trim() ?? "";
  return shopify || "Needs a type";
}

/** Shopify customer type wins when set; otherwise HubSpot company Type. */
export function resolvedCustomerType(shopifyType: string | null | undefined, hubspotType: string | null | undefined) {
  const shopify = shopifyType?.trim() ?? "";
  if (shopify) return shopify;
  return hubspotType?.trim() ?? "";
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
  return `COALESCE(NULLIF(btrim(a.customer_type), ''), NULLIF(btrim(h.customer_type), ''), '')`;
}

/** CRM ordering method; revenue method stays on each Shopify order row. */
export function resolvedOrderingMethodSql() {
  return `COALESCE(NULLIF(btrim(a.ordering_method), ''), NULLIF(btrim(h.ordering_method), ''), '')`;
}

export function distributorIndustryPredicate() {
  const list = DIRECT_DISTRIBUTOR_KEYS.map((value) => `'${value.replace(/'/g, "''")}'`).join(", ");
  return `lower(btrim(${resolvedIndustrySql()})) IN (${list})`;
}

/** Confident Shopify Direct, with distributor industries removed. `tagParam` is a `$n` slot. */
export function directOrderPredicate(tagParam: string) {
  return `o.ordering_method = 'Direct'
    AND o.direction = 'direct'
    AND o.exclude_from_direct = false
    AND o.revenue > 0
    AND NOT (COALESCE(o.tags, '') ~* ${tagParam})
    AND NOT (${distributorIndustryPredicate()})`;
}

/** Warehouse invoices stay in Nationwide. California and the Southeast drop them. */
export function warehouseAccountSql(region: RegionKey) {
  if (region === "nationwide") return "";
  return `AND a.name !~* '\\m(kehe|unfi)\\M'`;
}
