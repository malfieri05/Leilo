import { cache } from "react";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, type Sql } from "@/lib/db";
import { hubspotIndustryCte, hubspotIndustryJoin, resolvedCustomerSql } from "@/lib/sources/direct-model";
import type { AccountStatusLookup } from "@/lib/sources/account-status-model";

export * from "@/lib/sources/account-status-model";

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
