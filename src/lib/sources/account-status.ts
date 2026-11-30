import { cache } from "react";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { readModelsReady, rebuildReadModels } from "@/lib/sources/rebuild-read-models";
import {
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedCustomerSql,
} from "@/lib/sources/direct-model";
import { addDays } from "@/lib/sources/sales-overview-model";
import { NON_REVENUE_TAG_REGEX, SAMPLE_TAG_REGEX } from "@/lib/sources/revenue-classification";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";

export const accountStatusIds = ["active", "at-risk", "past", "prospect"] as const;
export type AccountStatusId = (typeof accountStatusIds)[number];

export type AccountStatusLookup = {
  byId: Map<string, AccountStatusId>;
  byNameKey: Map<string, AccountStatusId>;
};

/** Paid retailer orders that count toward shelf presence (any ordering method). */
export function retailerRevenueOrderSql(tagParam: string, alias = "o") {
  return `(
    (${alias}.source = 'shopify'
      AND ${alias}.ordering_method = 'Direct'
      AND ${alias}.direction = 'direct'
      AND ${alias}.exclude_from_direct = false
      AND ${alias}.revenue > 0
      AND NOT (COALESCE(${alias}.tags, '') ~* ${tagParam}))
    OR (${channelThroughPredicate("KEHE", alias)})
    OR (${channelThroughPredicate("DSD", alias)})
    OR (${alias}.source = 'unfi' AND ${alias}.direction = 'through' AND ${alias}.revenue > 0)
  )`;
}

export function statusFromLastShip(lastShip: string | null, today: string): AccountStatusId | null {
  if (!lastShip) return null;
  const ship = new Date(`${lastShip.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(ship.getTime())) return null;
  const d90 = new Date(`${addDays(today, -90)}T12:00:00`);
  const d150 = new Date(`${addDays(today, -150)}T12:00:00`);
  if (ship >= d90) return "active";
  if (ship >= d150) return "at-risk";
  return "past";
}

export function accountStatusLabel(status: AccountStatusId) {
  switch (status) {
    case "active":
      return "Active";
    case "at-risk":
      return "At Risk";
    case "past":
      return "Past";
    case "prospect":
      return "Prospect";
  }
}

export const loadAccountStatusLookup = cache(async function loadAccountStatusLookup(
  organizationId?: string,
  today?: string,
): Promise<AccountStatusLookup> {
  if (!hasDatabase()) return emptyLookup();
  const sql = getSql();
  if (!sql) return emptyLookup();
  const resolvedToday = today ?? new Date().toISOString().slice(0, 10);
  try {
    await ensureSchema();
    const org = organizationId ?? (await leiloOrganizationId(sql));
    if (!(await readModelsReady(sql, org))) {
      await rebuildReadModels(sql, org, resolvedToday);
    }
    if (await readModelsReady(sql, org)) return await queryStatusFromCommerce(sql, org, resolvedToday);
    return await queryStatusLookup(sql, org, resolvedToday);
  } catch {
    return emptyLookup();
  }
});

export async function loadAccountStatusLookupSafe(): Promise<AccountStatusLookup | { state: "error"; message: string }> {
  if (!hasDatabase()) return emptyLookup();
  const sql = getSql();
  if (!sql) return emptyLookup();
  const today = new Date().toISOString().slice(0, 10);
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    if (!(await readModelsReady(sql, organizationId))) {
      await rebuildReadModels(sql, organizationId, today);
    }
    if (await readModelsReady(sql, organizationId)) return await queryStatusFromCommerce(sql, organizationId, today);
    return await queryStatusLookup(sql, organizationId, today);
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function queryStatusFromCommerce(sql: Sql, organizationId: string, today: string): Promise<AccountStatusLookup> {
  const rows = asRows(
    await sql.query(
      `SELECT a.id::text AS id,
              lower(btrim(a.name)) AS name_key,
              c.last_ship::text AS last_ship,
              c.is_prospect
       FROM account_commerce c
       JOIN accounts a ON a.id = c.account_id
       WHERE c.organization_id = $1`,
      [organizationId],
    ),
  );
  return lookupFromRows(rows, today);
}

async function queryStatusLookup(sql: Sql, organizationId: string, today: string): Promise<AccountStatusLookup> {
  const params: unknown[] = [organizationId, NON_REVENUE_TAG_REGEX, SAMPLE_TAG_REGEX];
  const paidSql = retailerRevenueOrderSql("$2");
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       last_paid AS (
         SELECT o.account_id, MAX(o.ship_date) AS last_ship
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${paidSql}
           ${excludeDistributorAccountSql("a.name")}
         GROUP BY o.account_id
       ),
       prospect_accounts AS (
         SELECT a.id
         FROM accounts a
         ${hubspotIndustryJoin()}
         WHERE a.organization_id = $1
           ${excludeDistributorAccountSql("a.name")}
           AND NOT EXISTS (
             SELECT 1 FROM orders o
             WHERE o.account_id = a.id
               AND o.organization_id = $1
               AND o.ship_date IS NOT NULL
               AND ${paidSql}
           )
           AND (
             (${resolvedCustomerSql()}) ILIKE '%prospect%'
             OR EXISTS (
               SELECT 1 FROM orders s
               WHERE s.account_id = a.id
                 AND s.organization_id = $1
                 AND s.source = 'shopify'
                 AND s.tags ~* $3
             )
           )
       )
       SELECT
         a.id::text AS id,
         lower(btrim(a.name)) AS name_key,
         last_paid.last_ship::text AS last_ship,
         (prospect_accounts.id IS NOT NULL) AS is_prospect
       FROM accounts a
       LEFT JOIN last_paid ON last_paid.account_id = a.id
       LEFT JOIN prospect_accounts ON prospect_accounts.id = a.id
       WHERE a.organization_id = $1
         AND (last_paid.last_ship IS NOT NULL OR prospect_accounts.id IS NOT NULL)
         ${excludeDistributorAccountSql("a.name")}`,
      params,
    ),
  );

  return lookupFromRows(rows, today);
}

function lookupFromRows(rows: Record<string, unknown>[], today: string): AccountStatusLookup {
  const byId = new Map<string, AccountStatusId>();
  const byNameKey = new Map<string, AccountStatusId>();
  for (const row of rows) {
    const id = text(row.id);
    const nameKey = text(row.name_key);
    const lastShip = text(row.last_ship) || null;
    const isProspect = Boolean(row.is_prospect);
    const status =
      statusFromLastShip(lastShip, today) ?? (isProspect && !lastShip ? "prospect" : null);
    if (!status) continue;
    byId.set(id, status);
    if (nameKey) byNameKey.set(nameKey, status);
  }
  return { byId, byNameKey };
}

function emptyLookup(): AccountStatusLookup {
  return { byId: new Map(), byNameKey: new Map() };
}

export function lookupAccountStatus(
  lookup: AccountStatusLookup,
  account: { id?: string | null; name?: string | null },
): AccountStatusId | null {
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