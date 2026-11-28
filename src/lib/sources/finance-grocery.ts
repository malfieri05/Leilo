import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import {
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedIndustrySql,
} from "@/lib/sources/direct-model";
import { loadAccountStatusLookup, lookupAccountStatus, type AccountStatusId } from "@/lib/sources/account-status";
import { regionStates, type RegionKey, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export const GROCERY_INDUSTRY_TYPES = [
  "Independent Grocery",
  "Conventional Grocery",
  "Natural Chain Grocery",
  "Natural Grocery",
  "Supermarket",
] as const;

export type GroceryRetailerRow = {
  accountId: string;
  name: string;
  industry: string;
  region: string | null;
  revenueInPeriod: number;
  revenueLifetime: number;
  lastShip: string | null;
  locationCount: number;
  accountStatus: AccountStatusId | null;
};

export type GroceryFinanceContext =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "ready"; retailers: GroceryRetailerRow[]; periodLabel: string };

export async function loadGroceryFinanceContext(
  region: RegionKey,
  period: ResolvedPeriod,
): Promise<GroceryFinanceContext> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const today = new Date().toISOString().slice(0, 10);
    const [retailers, statusLookup] = await Promise.all([
      listGroceryRetailers(sql, organizationId, region, period),
      loadAccountStatusLookup(organizationId, today),
    ]);
    return {
      state: "ready",
      retailers: retailers.map((row) => ({
        ...row,
        accountStatus: lookupAccountStatus(statusLookup, { id: row.accountId, name: row.name }),
      })),
      periodLabel: period.label,
    };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function listGroceryRetailers(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
) {
  const params: unknown[] = [organizationId, [...GROCERY_INDUSTRY_TYPES]];
  const regionSql = accountRegion(region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       rolled AS (
         SELECT
           a.id,
           a.name,
           ${resolvedIndustrySql()} AS industry,
           NULLIF(btrim(a.region), '') AS region,
           COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue_period,
           COALESCE(SUM(o.revenue), 0) AS revenue_lifetime,
           MAX(o.ship_date) AS last_ship
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND o.revenue > 0
           AND o.ship_date IS NOT NULL
           ${regionSql}
         GROUP BY a.id, a.name, a.region, ${resolvedIndustrySql()}
       )
       SELECT
         id::text AS account_id,
         name,
         industry,
         region,
         revenue_period,
         revenue_lifetime,
         last_ship::text AS last_ship
       FROM rolled
       WHERE industry = ANY($2::text[])
       ORDER BY revenue_lifetime DESC, name
       LIMIT 200`,
      params,
    ),
  );

  return rows.map((row) => ({
    accountId: text(row.account_id),
    name: text(row.name),
    industry: text(row.industry),
    region: text(row.region) || null,
    revenueInPeriod: num(row.revenue_period),
    revenueLifetime: num(row.revenue_lifetime),
    lastShip: text(row.last_ship) || null,
    locationCount: 1,
    accountStatus: null,
  }));
}

function accountRegion(region: RegionKey, params: unknown[]) {
  const states = regionStates(region);
  if (!states) return "";
  const slots = states.map((state) => {
    params.push(state);
    return `$${params.length}`;
  });
  return `AND upper(btrim(a.region)) IN (${slots.join(", ")})`;
}

function between(column: string, from: string | null, to: string | null, params: unknown[]) {
  if (!from || !to) return "TRUE";
  params.push(from, to);
  return `${column} >= $${params.length - 1}::date AND ${column} <= $${params.length}::date`;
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