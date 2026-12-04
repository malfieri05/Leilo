import { cache } from "react";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, type Sql } from "@/lib/db";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedCustomerSql } from "@/lib/sources/direct-model";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";

export type AccountStatusLookup = {
  byId: Map<string, string>;
  byNameKey: Map<string, string>;
};

/** Paid retailer orders that count toward shelf presence (HubSpot Direct + through). */
export function retailerRevenueOrderSql(alias = "o") {
  return hubspotRetailerPaidSql(alias);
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
