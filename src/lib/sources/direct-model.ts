import { hubspotOverviewChannelSql } from "@/lib/sources/hubspot-sales-segment";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * HubSpot company Industry Types that are distributors, not Direct retailers. Not the same list as
 * `src/config/distributor-industries.ts` (it has no Sub-Distributor): this one decides Direct revenue, so merging the
 * two would move revenue totals.
 */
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

/**
 * Industry Type, Type, and ordering method looked up from HubSpot by company ID.
 *
 * - A HubSpot company row (`a.source = 'hubspot'`) is looked up by its own HubSpot id (`id:<external_id>`), so two
 *   companies that share a name never borrow each other's values.
 * - Rows from other systems (KEHE, DSD sheet, Shopify) carry no HubSpot id, so they can only be matched by name,
 *   and only when exactly one HubSpot company has that name (`name:<lower name>`). Ambiguous names stay unmatched.
 *
 * Queries bind the organization as `$1`.
 */
export function hubspotIndustryCte() {
  return `hubspot_industry AS (
    SELECT lookup_key, hubspot_external_id, industry_type, customer_type, ordering_method
    FROM hubspot_company_lookup
    WHERE organization_id = $1
    UNION ALL
    SELECT 'id:' || external_id, external_id,
           NULLIF(btrim(industry_type), ''), NULLIF(btrim(customer_type), ''), NULLIF(btrim(ordering_method), '')
    FROM accounts
    WHERE organization_id = $1
      AND source = 'hubspot'
      AND NOT EXISTS (SELECT 1 FROM hubspot_company_lookup existing WHERE existing.organization_id = $1)
  )`;
}

/** Lookup key for an `accounts` row. See {@link hubspotIndustryCte}. */
export function hubspotLookupKeySql(alias = "a") {
  return `CASE WHEN ${alias}.source = 'hubspot' THEN 'id:' || ${alias}.external_id ELSE 'name:' || lower(btrim(${alias}.name)) END`;
}

export function hubspotIndustryJoin() {
  return `LEFT JOIN hubspot_industry h ON h.lookup_key = ${hubspotLookupKeySql("a")}`;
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

/** HubSpot checkbox values are stored with semicolons. Match one selected option, not a partial word. */
export function companyOrderingMethodSql(methodSlot: string) {
  return `EXISTS (
    SELECT 1
    FROM unnest(string_to_array(COALESCE(${resolvedOrderingMethodSql()}, ''), ';')) AS ordering_part
    WHERE lower(btrim(ordering_part)) = lower(${methodSlot})
  )`;
}

export function distributorIndustryPredicate() {
  const list = DIRECT_DISTRIBUTOR_KEYS.map((value) => `'${value.replace(/'/g, "''")}'`).join(", ");
  return `lower(btrim(${resolvedIndustrySql()})) IN (${list})`;
}

/** HubSpot `#B-` Direct, with distributor industries removed. */
export function directOrderPredicate() {
  return `${hubspotOverviewChannelSql("direct")} AND NOT (${distributorIndustryPredicate()})`;
}

/** Warehouse invoices stay in Nationwide. California and the Southeast drop them. */
export function warehouseAccountSql(region: RegionKey) {
  if (region === "nationwide") return "";
  return `AND a.name !~* '\\m(kehe|unfi|rep[[:space:]]*rally)\\M'`;
}
