import { cache } from "react";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, type Sql } from "@/lib/db";
import { daysBetween } from "@/lib/sources/cohort-retention";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedCustomerSql } from "@/lib/sources/direct-model";
import { hubspotAccountHealthOrderSql, hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";

export type AccountStatusLookup = {
  byId: Map<string, string>;
  byNameKey: Map<string, string>;
};

/** Paid retailer orders that count toward shelf presence (HubSpot Direct + through). */
export function retailerRevenueOrderSql(alias = "o") {
  return hubspotRetailerPaidSql(alias);
}

/** Customer-type health cards: retailer-paid plus sales-to so distributor HubSpot types are visible. */
export function accountHealthOrderSql(alias = "o") {
  return hubspotAccountHealthOrderSql(alias);
}

/** HubSpot option value → the Type label shown in HubSpot. `CUSTOMER` is Mature Customer. */
const HUBSPOT_TYPE_LABELS: Record<string, string> = {
  CUSTOMER: "Mature Customer",
  PROSPECT: "Prospect",
  VENDOR: "Vendor",
  PARTNER: "Partner",
  RESELLER: "Reseller",
  OTHER: "Other",
  "Prospect Distributor": "Prospect – Distributor",
};

/** HubSpot company Type. Internal values map to the label on the property; mixed-case labels stay as stored. */
export function customerTypeLabel(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "No type";
  const known = HUBSPOT_TYPE_LABELS[trimmed];
  if (known) return known;
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  return trimmed.toLowerCase().replace(/(^|[^a-z0-9])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

/** Display group for a HubSpot company Type. Matching is case-insensitive. */
export function customerTypeTone(value: string): "current" | "at-risk" | "past" | "prospect" | "other" {
  const key = customerTypeLabel(value).trim().toLowerCase().replace(/[–—]/g, "-");
  if (key === "key customer" || key === "new customer" || key === "mature customer") return "current";
  if (key === "at risk customer") return "at-risk";
  if (key === "past customer" || key === "past distributor") return "past";
  if (key === "prospect" || key === "prospect - distributor") return "prospect";
  return "other";
}

/** HubSpot Type values that make up the living customer book (display order: Key → Mature → New → At Risk). */
export const TRACKED_CUSTOMER_TYPES = ["Key Customer", "Mature Customer", "New Customer", "At Risk Customer"] as const;
export type TrackedCustomerType = (typeof TRACKED_CUSTOMER_TYPES)[number];

/** HubSpot stored types shown as fixed health slots after At Risk. */
export const HEALTH_STORED_SLOTS = ["Past Customer"] as const;
export type HealthStoredSlot = (typeof HEALTH_STORED_SLOTS)[number];

/** HubSpot types kept out of Health snapshot (shown under Distribution Snapshot or dropped). */
export const HEALTH_HIDDEN_TYPES = [
  "No type",
  "Prospect",
  "Partner",
  "Other",
  "Active Distributor",
  "Past Distributor",
] as const;

/**
 * Industry Type slots for HubSpot companies with Type = Active Distributor. Not the same list as
 * `src/config/distributor-industries.ts`, which decides who is a customer; keep them apart.
 */
export const ACTIVE_DISTRIBUTOR_INDUSTRIES = [
  "Regional Distributor",
  "Smoke Shop Cash and Carry/Distributor",
  "Independent Distributor",
  "Mainline Distributor",
] as const;
export type ActiveDistributorIndustrySlot = (typeof ACTIVE_DISTRIBUTOR_INDUSTRIES)[number];

export type HealthTypeRow = { type: string; count: number; priorCount: number | null };

export function isTrackedCustomerType(value: string): value is TrackedCustomerType {
  return (TRACKED_CUSTOMER_TYPES as readonly string[]).includes(customerTypeLabel(value));
}

/** HubSpot Type as of a date. Past / no orders are null so they stay out of Total. */
export function classifyTrackedType(paidOrders: number, lastOrder: string | null, asOf: string): TrackedCustomerType | null {
  if (!lastOrder || paidOrders < 1) return null;
  const days = daysBetween(lastOrder, asOf);
  if (days >= 180) return null;
  if (days >= 120) return "At Risk Customer";
  if (paidOrders >= 16) return "Key Customer";
  if (paidOrders >= 3) return "Mature Customer";
  return "New Customer";
}

export function mergeHealthTypes(
  stored: { type: string; count: number }[],
  current: { type: string; count: number }[],
  prior: { type: string; count: number }[] | null,
): HealthTypeRow[] {
  const currentMap = new Map(current.map((row) => [customerTypeLabel(row.type), row.count]));
  const priorMap = new Map((prior ?? []).map((row) => [customerTypeLabel(row.type), row.count]));
  const tracked = TRACKED_CUSTOMER_TYPES.map((type) => ({
    type,
    count: currentMap.get(type) ?? 0,
    priorCount: prior ? (priorMap.get(type) ?? 0) : null,
  }));
  const rest = stored
    .filter((row) => {
      const label = customerTypeLabel(row.type);
      if (isTrackedCustomerType(row.type)) return false;
      return !(HEALTH_STORED_SLOTS as readonly string[]).includes(label);
    })
    .map((row) => ({ type: row.type, count: row.count, priorCount: null }));
  const slots = HEALTH_STORED_SLOTS.map((type) => {
    const match = stored.find((row) => customerTypeLabel(row.type) === type);
    return { type, count: match?.count ?? 0, priorCount: null as number | null };
  });
  return [...tracked, ...slots, ...rest];
}

export function customerCountDelta(current: number, prior: number | null) {
  if (prior == null) return "Locations";
  if (prior === 0) return "No locations last year";
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs last year (${prior.toLocaleString()})`;
}

export function customerCountTone(current: number, prior: number | null, invert = false): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  const up = current > prior;
  if (invert) return up ? "down" : "up";
  return up ? "up" : "down";
}

const TRACKED_TYPE_INFO: Record<TrackedCustomerType, string> = {
  "Key Customer":
    "Paid orders in this sales view: 16 or more, with the last paid ship date fewer than 120 days before the period end. The percent compares the same rules at the prior-year comparison date.",
  "New Customer":
    "Paid orders in this view: 1 or 2, with the last paid ship date fewer than 120 days before the period end. The percent compares the same rules at the prior-year comparison date.",
  "Mature Customer":
    "Paid orders in this view: 3 to 15, with the last paid ship date fewer than 120 days before the period end. The percent compares the same rules at the prior-year comparison date.",
  "At Risk Customer":
    "Last paid ship date in this view is 120 to 179 days before the period end. The percent compares the same window at the prior-year comparison date.",
};

/** Channel customer cards. Same order rules as Sales Overview, limited to this tab's ordering method. */
export function channelHealthMetricInfo(label: string, method: string) {
  if (label === "Lifetime" || label === "Lifetime locations" || label === "Lifetime accounts") {
    return healthMetricInfo(label);
  }
  if (label === TOTAL_CUSTOMER_LOCATIONS || label === "Total customers") {
    return `Sum of Key, Mature, New, and At Risk locations (HubSpot companies) whose HubSpot ordering method includes ${method}. Those four come from paid ${method} order count and recency as of the period end. The percent is versus the same total at the prior-year comparison date.`;
  }
  if (label === "Key Customer") {
    return `Paid ${method} orders: 16 or more, with the last paid ship date fewer than 120 days before the period end. The company ordering method includes ${method}. The percent compares the same rules at the prior-year comparison date.`;
  }
  if (label === "New Customer") {
    return `Paid ${method} orders: 1 or 2, with the last paid ship date fewer than 120 days before the period end. The company ordering method includes ${method}. The percent compares the same rules at the prior-year comparison date.`;
  }
  if (label === "Mature Customer") {
    return `Paid ${method} orders: 3 to 15, with the last paid ship date fewer than 120 days before the period end. The company ordering method includes ${method}. The percent compares the same rules at the prior-year comparison date.`;
  }
  if (label === "At Risk Customer") {
    return `Last paid ${method} ship date is 120 to 179 days before the period end. The company ordering method includes ${method}. The percent compares the same window at the prior-year comparison date.`;
  }
  const name = customerTypeLabel(label);
  if (name === "Past Customer") {
    return `Companies whose HubSpot ordering method includes ${method}, whose company Type is Past Customer, and that are not currently Key, Mature, New, or At Risk. Each company is counted once.`;
  }
  return `Companies whose HubSpot ordering method includes ${method} and whose company Type is ${name}. The count uses the current HubSpot Type.`;
}

/** Label of the Location snapshot tile that adds up Key, Mature, New, and At Risk. */
export const TOTAL_CUSTOMER_LOCATIONS = "Total customer locations";

/** Tooltip copy for health snapshot KPI labels. */
export function healthMetricInfo(label: string) {
  if (label === TOTAL_CUSTOMER_LOCATIONS || label === "Total customers") {
    return "Sum of Key, Mature, New, and At Risk locations in this sales view. A location is the HubSpot company an order is attached to. ARK classifies those four from paid order count and recency as of the period end, not from the HubSpot Type field. The percent is versus the same total at the prior-year comparison date.";
  }
  if (label === "Lifetime" || label === "Lifetime locations" || label === "Lifetime accounts") {
    return "Distinct locations in this sales view with at least one shipped order in scope. A location is the HubSpot company an order is attached to, so a chain with many stores counts once per store. Each location is counted once.";
  }
  if ((TRACKED_CUSTOMER_TYPES as readonly string[]).includes(label)) {
    return TRACKED_TYPE_INFO[label as TrackedCustomerType];
  }
  const name = customerTypeLabel(label);
  if (name === "Past Customer") {
    return "Locations whose HubSpot company Type is Past Customer and that are not currently Key, Mature, New, or At Risk by order count and recency. Each location is counted once, in one tile.";
  }
  if (name === "No type") {
    return "Locations in this view whose HubSpot company Type is blank.";
  }
  if (label === "Active distributors" || name === "Active Distributor") {
    return "HubSpot companies with company Type Active Distributor. Counts come from the daily HubSpot company sync (one company per name), not from order history.";
  }
  if ((ACTIVE_DISTRIBUTOR_INDUSTRIES as readonly string[]).includes(label)) {
    return `HubSpot companies with Type Active Distributor and Industry Type ${label}. Counts come from the daily HubSpot company sync.`;
  }
  return `Locations in this view with HubSpot company Type ${name}. ARK uses the value stored in HubSpot and does not recompute Type from ship dates.`;
}

/** Fails instead of returning no statuses, so a database hiccup is never saved in the shared cache. */
export async function requireAccountStatusLookup(sql: Sql, organizationId: string): Promise<AccountStatusLookup> {
  return queryCustomerTypes(sql, organizationId);
}

export const loadAccountStatusLookup = cache(async function loadAccountStatusLookup(
  organizationId?: string,
): Promise<AccountStatusLookup> {
  if (!hasDatabase()) return emptyLookup();
  const sql = getSql();
  if (!sql) return emptyLookup();
  try {
    await ensureSchema();
    const org = organizationId ?? (await leiloOrganizationId(sql));
    return await queryCustomerTypes(sql, org);
  } catch {
    return emptyLookup();
  }
});

async function queryCustomerTypes(sql: Sql, organizationId: string): Promise<AccountStatusLookup> {
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT a.id::text AS id,
              lower(btrim(a.name)) AS name_key,
              NULLIF(btrim(${resolvedCustomerSql()}), '') AS customer_type
       FROM accounts a
       ${hubspotIndustryJoin()}
       WHERE a.organization_id = $1
         AND NULLIF(btrim(${resolvedCustomerSql()}), '') IS NOT NULL
       ORDER BY (a.source = 'hubspot'), a.updated_at`,
      [organizationId],
    ),
  );
  const byId = new Map<string, string>();
  const byNameKey = new Map<string, string>();
  for (const row of rows) {
    const id = text(row.id);
    const nameKey = text(row.name_key);
    const customerType = text(row.customer_type).trim();
    if (!customerType) continue;
    if (id) byId.set(id, customerType);
    if (nameKey) byNameKey.set(nameKey, customerType);
  }
  return { byId, byNameKey };
}

function emptyLookup(): AccountStatusLookup {
  return { byId: new Map(), byNameKey: new Map() };
}

export function lookupAccountStatus(
  lookup: AccountStatusLookup,
  account: { id?: string | null; name?: string | null },
): string | null {
  if (account.id && lookup.byId.has(account.id)) return lookup.byId.get(account.id)!;
  const key = (account.name ?? "").trim().toLowerCase();
  if (key && lookup.byNameKey.has(key)) return lookup.byNameKey.get(key)!;
  return null;
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}
