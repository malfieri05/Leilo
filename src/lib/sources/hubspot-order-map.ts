import { isoDate } from "@/lib/sources/fields";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";
import {
  isHubSpotFaireCompany,
  isHubSpotKeheCompany,
  isHubSpotMainlineIndustry,
  isHubSpotRepRallyCompany,
  isHubSpotUnfiCompany,
  normalizeHubSpotCompanyName,
  normalizeHubSpotOrderName,
} from "@/lib/sources/hubspot-sales-segment";

export const ORDER_CORE_PROPERTIES = [
  "hs_order_name",
  "hs_total_price",
  "hs_currency_code",
  "hs_external_order_id",
  "hs_createdate",
] as const;

export const ORDER_OPTIONAL_PROPERTIES = [
  "hs_processed_date",
  "fulfilled_date",
  "hs_external_created_date",
  "hs_source_store",
  "dsd_partner",
  "dsd_distributor",
  "hs_pipeline_stage",
  "kehe_order_key",
  "dsd_order_key",
  "hs_subtotal_price",
  "hs_shipping_cost",
  "hs_tax",
  "hs_is_canceled",
  "hs_payment_status",
  "hs_tags",
  "hs_object_source_detail_1",
  "hs_shipping_address_state",
  "hs_shipping_address_city",
  "hs_pipeline",
  // KEHE fill dollars. A 400 drops a name HubSpot does not have; the other name is the fallback.
  "kehe_product_ordered",
  "kehe_product_shipped",
  "product_ordered",
  "product_shipped",
] as const;

export const KEHE_PIPELINE_ID = "971689544";
export const KEHE_SHIPPED_STAGE = "1500654253";
export const KEHE_UNFILLED_STAGE = "1508836188";

export const ORDER_READ_PROPERTIES = [...ORDER_CORE_PROPERTIES, ...ORDER_OPTIONAL_PROPERTIES];

export type HubSpotSearchFilter = {
  propertyName: string;
  operator: string;
  value: string;
};

/** Prefix searches are exhaustive (object-id cursor). Source Store only where UNFI may lack a `#U-` name yet. */
export const HUBSPOT_ORDER_SEARCHES: { label: string; filters: HubSpotSearchFilter[] }[] = [
  { label: "#B-", filters: [{ propertyName: "hs_order_name", operator: "CONTAINS_TOKEN", value: "#B-" }] },
  { label: "#K-", filters: [{ propertyName: "hs_order_name", operator: "CONTAINS_TOKEN", value: "#K-" }] },
  { label: "#DSD-", filters: [{ propertyName: "hs_order_name", operator: "CONTAINS_TOKEN", value: "#DSD-" }] },
  { label: "#U-", filters: [{ propertyName: "hs_order_name", operator: "CONTAINS_TOKEN", value: "#U-" }] },
  { label: "UNFI store", filters: [{ propertyName: "hs_source_store", operator: "EQ", value: "UNFI" }] },
  { label: "RepRally", filters: [{ propertyName: "hs_tags", operator: "CONTAINS_TOKEN", value: "RepRally" }] },
  { label: "Faire", filters: [{ propertyName: "hs_tags", operator: "CONTAINS_TOKEN", value: "Faire" }] },
];

export type HubSpotLinkedCompany = {
  id: string;
  name: string;
  industryType: string | null;
};

export function hubspotPropertyDate(value: string | null | undefined) {
  const text = (value ?? "").trim();
  if (!text) return null;
  const fromIso = isoDate(text);
  if (fromIso) return fromIso;
  if (/^\d{10,13}$/.test(text)) {
    const ms = text.length <= 10 ? Number(text) * 1000 : Number(text);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

const VOID_PAYMENT = /^(refunded|voided|cancelled|canceled)$/i;

/** Cancelled, voided, or fully refunded. Payment Pending and Partially Refunded still count. */
export function hubspotOrderIsExcluded(properties: Record<string, string | null | undefined>) {
  const canceled = (properties.hs_is_canceled ?? "").trim().toLowerCase();
  if (canceled === "true" || canceled === "1" || canceled === "yes") return true;
  if (VOID_PAYMENT.test((properties.hs_payment_status ?? "").trim())) return true;
  return (properties.hs_pipeline_stage ?? "").toLowerCase().includes("cancel");
}

/** Product dollars for SKU lines. Subtotal when HubSpot has it, else total minus shipping and tax. */
export function hubspotProductRevenue(properties: Record<string, string | null | undefined>) {
  const subtotal = hubspotMoney(properties.hs_subtotal_price);
  if (subtotal != null) return subtotal;
  const total = hubspotMoney(properties.hs_total_price);
  if (total == null) return null;
  const shipping = hubspotMoney(properties.hs_shipping_cost) ?? 0;
  const tax = hubspotMoney(properties.hs_tax) ?? 0;
  return Math.round((total - shipping - tax) * 100) / 100;
}

export function hubspotOrderMoney(properties: Record<string, string | null | undefined>) {
  const excluded = hubspotOrderIsExcluded(properties);
  const fill = hubspotKeheFill(properties);
  return {
    excluded,
    revenue: excluded ? 0 : hubspotMoney(properties.hs_total_price),
    shippingCost: hubspotMoney(properties.hs_shipping_cost),
    productRevenue: excluded ? 0 : hubspotProductRevenue(properties),
    casesOrdered: fill.productOrdered,
    casesShipped: fill.productShipped,
  };
}

/** KEHE report week and product dollars. Null dollars mean the properties were not on the payload. */
export function hubspotKeheFill(properties: Record<string, string | null | undefined>) {
  const ordered = keyedMoney(properties, "kehe_product_ordered", "product_ordered");
  const shipped = keyedMoney(properties, "kehe_product_shipped", "product_shipped");
  const dollarsRead = ordered !== undefined || shipped !== undefined;
  return {
    dollarsRead,
    productOrdered: ordered ?? null,
    productShipped: dollarsRead ? (shipped ?? (ordered != null ? 0 : null)) : null,
    reportWeek:
      hubspotPropertyDate(properties.hs_external_created_date) ??
      hubspotPropertyDate(properties.hs_processed_date),
    pipelineId: (properties.hs_pipeline ?? "").trim() || null,
    pipelineStage: (properties.hs_pipeline_stage ?? "").trim() || null,
  };
}

function hubspotMoney(value: string | null | undefined) {
  return firstMoney(value);
}

/** `undefined` when neither property was on the payload. A present blank KEHE field does not fall through. */
function keyedMoney(
  properties: Record<string, string | null | undefined>,
  primary: string,
  fallback: string,
) {
  if (Object.prototype.hasOwnProperty.call(properties, primary)) return firstMoney(properties[primary]);
  if (Object.prototype.hasOwnProperty.call(properties, fallback)) return firstMoney(properties[fallback]);
  return undefined;
}

function firstMoney(...values: (string | null | undefined)[]) {
  for (const value of values) {
    const text = (value ?? "").trim();
    if (!text) continue;
    const amount = Number(text);
    if (Number.isFinite(amount)) return amount;
  }
  return null;
}

/** Fulfilled when HubSpot has it. KEHE/DSD use processed date because fulfilled is empty. */
export function hubspotOrderShipDate(properties: Record<string, string | null | undefined>) {
  return (
    hubspotPropertyDate(properties.fulfilled_date) ??
    hubspotPropertyDate(properties.hs_processed_date) ??
    hubspotPropertyDate(properties.hs_external_created_date) ??
    hubspotPropertyDate(properties.hs_createdate)
  );
}

export function isHubSpotDsdReturn(orderName: string | null | undefined, pipelineStage?: string | null) {
  const name = normalizeHubSpotOrderName(orderName);
  if (/#?dsd-r-/i.test(name)) return true;
  return (pipelineStage ?? "").toLowerCase().includes("return");
}

export function retailerLabelFromOrderKey(orderKey: string | null | undefined) {
  const parts = (orderKey ?? "")
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 3) return "";
  if (/^(kehe|unfi)$/i.test(parts[0] ?? "")) return parts[parts.length - 1] ?? "";
  return "";
}

export function dsdPartnerFromHubSpotOrder(input: {
  orderPartner?: string | null;
  sourceStore?: string | null;
  dsdOrderKey?: string | null;
  companyPartner?: string | null;
}) {
  const fromOrder = (input.orderPartner ?? "").trim();
  if (fromOrder) return normalizePartnerName(fromOrder);
  const fromCompany = (input.companyPartner ?? "").trim();
  if (fromCompany) return normalizePartnerName(fromCompany);
  const fromStore = partnerFromSourceStore(input.sourceStore);
  if (fromStore) return fromStore;
  const fromKey = partnerFromDsdOrderKey(input.dsdOrderKey);
  if (fromKey) return fromKey;
  return "";
}

export function pickHubSpotRetailerCompany(
  companies: HubSpotLinkedCompany[],
  orderKey: string | null | undefined,
): string | null {
  const stores = companies.filter(
    (company) => !isHubSpotRepRallyCompany(company.name) && !isHubSpotFaireCompany(company.name),
  );
  if (stores.length === 0) return null;
  if (stores.length === 1) return stores[0]?.id ?? null;

  const keyLabel = retailerLabelFromOrderKey(orderKey);
  const labeled = keyLabel ? stores.filter((company) => namesOverlap(company.name, keyLabel)) : [];
  const pool = labeled.length > 0 ? labeled : stores;
  const notParent = pool.filter(
    (company) =>
      !isHubSpotKeheCompany(company.name) &&
      !isHubSpotUnfiCompany(company.name) &&
      !isHubSpotMainlineIndustry(company.industryType),
  );
  const storeLike = notParent.filter((company) => looksLikeStorefront(company.name));
  if (storeLike.length === 1) return storeLike[0]?.id ?? null;
  if (storeLike.length > 1) return longestName(storeLike).id;
  if (notParent.length >= 1) return longestName(notParent).id;
  return longestName(pool).id;
}

export function looksLikeStorefront(name: string) {
  return /#\s*\d+|\b\d{2,}\b|\b(store|market|liquor|grocery|mart)\b| - /.test(name);
}

function partnerFromSourceStore(store: string | null | undefined) {
  const text = (store ?? "").trim();
  const match = text.match(/^dsd\s*[–—-]\s*(.+)$/i);
  if (!match?.[1]) return "";
  return normalizePartnerName(match[1]);
}

function partnerFromDsdOrderKey(key: string | null | undefined) {
  const parts = (key ?? "").split("|").map((part) => part.trim());
  if (parts.length < 2 || !/^dsd/i.test(parts[0] ?? "")) return "";
  return normalizePartnerName(parts[1] ?? "");
}

function namesOverlap(left: string, right: string) {
  const a = normalizeHubSpotCompanyName(left);
  const b = normalizeHubSpotCompanyName(right);
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const tokensA = significantTokens(a);
  const tokensB = significantTokens(b);
  const overlap = tokensA.filter((token) => tokensB.includes(token));
  return overlap.length >= 2 || (overlap.length === 1 && (overlap[0]?.length ?? 0) >= 8);
}

function significantTokens(name: string) {
  const stop = new Set(["the", "and", "llc", "inc", "co", "for", "of", "store"]);
  return name.split(/[^a-z0-9]+/).filter((token) => token.length >= 3 && !stop.has(token));
}

function longestName(companies: HubSpotLinkedCompany[]) {
  return [...companies].sort((left, right) => right.name.length - left.name.length || left.id.localeCompare(right.id))[0]!;
}
