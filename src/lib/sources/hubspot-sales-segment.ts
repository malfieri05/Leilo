import type { OrderingMethod, SalesDirection } from "@/lib/sources/types";

/** DSD sales-to industries on a `#B-` order. Mainline stays out. Smoke/Head Shop is a retailer. */
export const HUBSPOT_DSD_INDUSTRIES = [
  "Regional Distributor",
  "Independent Distributor",
  "Smoke Shop Cash and Carry/Distributor",
] as const;

export const HUBSPOT_MAINLINE_INDUSTRY = "Mainline Distributor";

const DSD_INDUSTRY_KEYS = new Set(HUBSPOT_DSD_INDUSTRIES.map((value) => value.toLowerCase()));

export type HubSpotSalesSegment =
  | "direct"
  | "to-kehe"
  | "to-unfi"
  | "to-dsd"
  | "through-kehe"
  | "through-dsd"
  | "through-unfi"
  | "unclassified"
  | "ignore";

export type HubSpotSalesClassification = {
  segment: HubSpotSalesSegment;
  orderingMethod: OrderingMethod;
  direction: SalesDirection;
  excludeFromDirect: boolean;
  reviewReason: string | null;
};

export function normalizeHubSpotOrderName(name: string | null | undefined) {
  return (name ?? "").trim().replace(/\s+/g, " ").replace(/[\u2013\u2014]/g, "-");
}

export function normalizeHubSpotCompanyName(name: string | null | undefined) {
  return (name ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.,;]+$/g, "")
    .toLowerCase();
}

/** `#B-`, `B-`, `#K-`, `#DSD-`, `#U-`, including a unicode dash. */
export function hubspotOrderPrefix(name: string | null | undefined): "B" | "K" | "DSD" | "U" | null {
  const text = normalizeHubSpotOrderName(name).replace(/^#/, "");
  if (/^dsd-/i.test(text)) return "DSD";
  if (/^b-/i.test(text)) return "B";
  if (/^k-/i.test(text)) return "K";
  if (/^u-/i.test(text)) return "U";
  return null;
}

/** When the order name has no prefix, Source Store still maps the channel. */
export function hubspotSourceStoreChannel(store: string | null | undefined): "B" | "K" | "DSD" | "U" | null {
  const text = (store ?? "").trim();
  if (!text) return null;
  if (/^kehe$/i.test(text)) return "K";
  if (/^unfi$/i.test(text)) return "U";
  if (/^dsd\b/i.test(text)) return "DSD";
  return null;
}

export function isHubSpotKeheCompany(name: string | null | undefined) {
  const key = normalizeHubSpotCompanyName(name);
  return key === "kehe distributors, llc" || key === "kehe distributors llc";
}

/** Exact `UNFI`, or UNFI as a word anywhere in the company name (`UNFI Accounts Payable`). */
export function isHubSpotUnfiCompany(name: string | null | undefined) {
  const key = normalizeHubSpotCompanyName(name);
  if (!key) return false;
  return /\bunfi\b/.test(key);
}

/**
 * Channel for a `#B-`, RepRally, or Faire order from the linked company.
 * `#K-`, `#DSD-`, and `#U-` stay `Other` so sales-through is not mixed into these cards.
 */
export function hubspotSalesToChannelSql(account = "a", order = "o") {
  const name = `regexp_replace(lower(btrim(${account}.name)), '[.,;]+$', '')`;
  const industry = `lower(btrim(${account}.industry_type))`;
  const industries = HUBSPOT_DSD_INDUSTRIES.map((value) => `'${value.toLowerCase().replace(/'/g, "''")}'`).join(", ");
  const orderName = `split_part(${order}.tags, ' | ', 1)`;
  const inUniverse = `(
    ${orderName} ~* '^#?[[:space:]]*b-'
    OR ${order}.tags ~* '\\m(reprally|faire)\\M'
    OR (
      ${order}.direction IN ('direct', 'to')
      AND ${order}.ordering_method IN ('Direct', 'KEHE', 'DSD', 'UNFI', 'Unclassified')
      AND ${orderName} !~* '^#?[[:space:]]*(k|dsd|u)-'
    )
  )`;
  return `CASE
    WHEN NOT ${inUniverse} THEN 'Other'
    WHEN replace(${name}, '-', ' ') IN ('rep rally', 'reprally') THEN 'Unclassified'
    WHEN ${name} = 'faire' THEN 'Unclassified'
    WHEN COALESCE(${name}, '') = '' AND COALESCE(${industry}, '') = '' THEN 'Unclassified'
    WHEN ${name} IN ('kehe distributors, llc', 'kehe distributors llc') THEN 'KEHE'
    WHEN ${name} ~ '\\munfi\\M' THEN 'UNFI'
    WHEN ${industry} IN (${industries}) THEN 'DSD'
    WHEN ${industry} = 'mainline distributor' THEN 'Unclassified'
    ELSE 'Direct'
  END`;
}

/** Platform company or contact on Rep Rally Shopify orders. Never the landed store. */
export function isHubSpotRepRallyCompany(name: string | null | undefined) {
  const key = normalizeHubSpotCompanyName(name).replace(/-/g, " ");
  return key === "rep rally" || key === "reprally";
}

/** Platform company on Faire Shopify orders. Never the landed store. */
export function isHubSpotFaireCompany(name: string | null | undefined) {
  return normalizeHubSpotCompanyName(name) === "faire";
}

const REPRALLY_TAG = /^reprally$/i;
const FAIRE_TAG = /^faire$/i;

function hasHubSpotOrderTag(tags: string | null | undefined, pattern: RegExp) {
  if (!tags) return false;
  return tags
    .split(/[;,|]/)
    .map((part) => part.trim())
    .some((part) => pattern.test(part));
}

/** HubSpot order tag `RepRally`. Token split matches Shopify tag lists. */
export function hasHubSpotRepRallyTag(tags: string | null | undefined) {
  return hasHubSpotOrderTag(tags, REPRALLY_TAG);
}

/** HubSpot order tag `Faire`. Counted as Direct, same as Rep Rally. */
export function hasHubSpotFaireTag(tags: string | null | undefined) {
  return hasHubSpotOrderTag(tags, FAIRE_TAG);
}

export function isHubSpotDsdIndustry(industry: string | null | undefined) {
  return DSD_INDUSTRY_KEYS.has((industry ?? "").trim().toLowerCase());
}

export function isHubSpotMainlineIndustry(industry: string | null | undefined) {
  return (industry ?? "").trim().toLowerCase() === HUBSPOT_MAINLINE_INDUSTRY.toLowerCase();
}

/**
 * HubSpot Sales Overview orders. Other prefixes are ignored unless Source Store, RepRally, or Faire maps the channel.
 * `oldDirect` marks an order found by hubspot-old-direct.ts, which is treated as `#B-`.
 */
export function classifyHubSpotOverviewOrder(input: {
  orderName: string | null | undefined;
  companyName: string | null | undefined;
  companyIndustryType: string | null | undefined;
  sourceStore?: string | null | undefined;
  tags?: string | null | undefined;
  oldDirect?: boolean;
}): HubSpotSalesClassification {
  const prefix =
    hubspotOrderPrefix(input.orderName) ?? hubspotSourceStoreChannel(input.sourceStore) ?? (input.oldDirect ? "B" : null);
  if (prefix === "K") return through("KEHE", "through-kehe");
  if (prefix === "DSD") return through("DSD", "through-dsd");
  if (prefix === "U") return through("UNFI", "through-unfi");
  if (prefix !== "B" && !hasHubSpotRepRallyTag(input.tags) && !hasHubSpotFaireTag(input.tags)) return ignored();

  const companyName = input.companyName?.trim() ?? "";
  const industry = input.companyIndustryType?.trim() ?? "";
  if (isHubSpotRepRallyCompany(companyName)) {
    return review("Unclassified", "to", "reprally_platform_company");
  }
  if (isHubSpotFaireCompany(companyName)) {
    return review("Unclassified", "to", "faire_platform_company");
  }
  if (!companyName && !industry) {
    return review("Unclassified", "to", "missing_company_association");
  }
  if (isHubSpotKeheCompany(companyName)) return invoice("KEHE", "to", "to-kehe");
  if (isHubSpotUnfiCompany(companyName)) return invoice("UNFI", "to", "to-unfi");
  if (isHubSpotDsdIndustry(industry)) return invoice("DSD", "to", "to-dsd");
  if (isHubSpotMainlineIndustry(industry)) {
    return review("Unclassified", "to", "mainline_distributor");
  }
  return {
    segment: "direct",
    orderingMethod: "Direct",
    direction: "direct",
    excludeFromDirect: false,
    reviewReason: null,
  };
}

export const HUBSPOT_ORDER_SOURCE = "hubspot";

/** Sales Overview method cards: HubSpot `#B-` rows already classified as Direct or sales TO. */
export function hubspotOverviewToSql(alias = "o") {
  return `${alias}.source = 'hubspot'
    AND COALESCE(${alias}.revenue, 0) > 0
    AND (
      (${alias}.ordering_method = 'Direct' AND ${alias}.direction = 'direct' AND ${alias}.exclude_from_direct = false)
      OR (${alias}.ordering_method IN ('KEHE', 'UNFI', 'DSD') AND ${alias}.direction = 'to')
    )`;
}

/** Paid retailer orders: HubSpot Direct plus sales through KEHE / DSD / UNFI. Through includes returns (negative). */
export function hubspotRetailerPaidSql(alias = "o") {
  return `${alias}.source = 'hubspot'
    AND (
      (${alias}.ordering_method = 'Direct' AND ${alias}.direction = 'direct' AND ${alias}.exclude_from_direct = false AND COALESCE(${alias}.revenue, 0) > 0)
      OR (${alias}.ordering_method IN ('KEHE', 'UNFI', 'DSD') AND ${alias}.direction = 'through' AND COALESCE(${alias}.revenue, 0) <> 0)
    )`;
}

/**
 * Account-health order scope: retailer-paid (Direct + through) plus sales-to distributor invoices.
 * Without sales-to, HubSpot types like Active Distributor stay at 0/1 even when distributors have DSD/KEHE/UNFI invoices.
 */
export function hubspotAccountHealthOrderSql(alias = "o") {
  return `${alias}.source = 'hubspot'
    AND (
      (${alias}.ordering_method = 'Direct' AND ${alias}.direction = 'direct' AND ${alias}.exclude_from_direct = false AND COALESCE(${alias}.revenue, 0) > 0)
      OR (${alias}.ordering_method IN ('KEHE', 'UNFI', 'DSD') AND ${alias}.direction = 'through' AND COALESCE(${alias}.revenue, 0) <> 0)
      OR (${alias}.ordering_method IN ('KEHE', 'UNFI', 'DSD') AND ${alias}.direction = 'to' AND COALESCE(${alias}.revenue, 0) > 0)
    )`;
}

export function hubspotOverviewChannelSql(channel: "all" | "direct" | "kehe" | "dsd" | "unfi", alias = "o") {
  const paid = `COALESCE(${alias}.revenue, 0) > 0`;
  switch (channel) {
    case "direct":
      return `${alias}.source = 'hubspot' AND ${paid} AND ${alias}.ordering_method = 'Direct' AND ${alias}.direction = 'direct' AND ${alias}.exclude_from_direct = false`;
    case "kehe":
      return `${alias}.source = 'hubspot' AND ${paid} AND ${alias}.ordering_method = 'KEHE' AND ${alias}.direction = 'to'`;
    case "dsd":
      return `${alias}.source = 'hubspot' AND ${paid} AND ${alias}.ordering_method = 'DSD' AND ${alias}.direction = 'to'`;
    case "unfi":
      return `${alias}.source = 'hubspot' AND ${paid} AND ${alias}.ordering_method = 'UNFI' AND ${alias}.direction = 'to'`;
    default:
      return hubspotOverviewToSql(alias);
  }
}

function through(orderingMethod: "KEHE" | "DSD" | "UNFI", segment: HubSpotSalesSegment): HubSpotSalesClassification {
  return {
    segment,
    orderingMethod,
    direction: "through",
    excludeFromDirect: true,
    reviewReason: null,
  };
}

function invoice(
  orderingMethod: "KEHE" | "DSD" | "UNFI",
  direction: "to",
  segment: HubSpotSalesSegment,
): HubSpotSalesClassification {
  return {
    segment,
    orderingMethod,
    direction,
    excludeFromDirect: true,
    reviewReason: null,
  };
}

function review(
  orderingMethod: OrderingMethod,
  direction: SalesDirection,
  reviewReason: string,
): HubSpotSalesClassification {
  return {
    segment: "unclassified",
    orderingMethod,
    direction,
    excludeFromDirect: true,
    reviewReason,
  };
}

function ignored(): HubSpotSalesClassification {
  return {
    segment: "ignore",
    orderingMethod: "Unclassified",
    direction: "to",
    excludeFromDirect: true,
    reviewReason: null,
  };
}
