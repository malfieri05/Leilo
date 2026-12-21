import { accountRollupKeySql, accountRootJoinSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import type { Sql } from "@/lib/db";
import { hubspotIndustryCte, hubspotIndustryJoin } from "@/lib/sources/direct-model";
import { hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import { shipStateRegionSql } from "@/lib/sources/landed-state";
import { addDays, cityFromAccountAddress, type RegionKey } from "@/lib/sources/sales-overview-model";

export type DirectActivityKind = "locations" | "accounts";
export type DirectActivityDays = 30 | 60 | 90;

export type DirectActivityRow = {
  name: string;
  city: string | null;
  state: string | null;
  revenue: number;
  locationCount: number | null;
};

/** Same Direct scope and rolling window as the hero counts. Not called during page load. */
export function directActivityStatement(
  organizationId: string,
  region: RegionKey,
  today: string,
  kind: DirectActivityKind,
  days: DirectActivityDays,
) {
  const params: unknown[] = [organizationId, addDays(today, -days)];
  const where = `o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(region, params)}`;
  const window = "o.ship_date IS NOT NULL AND o.ship_date >= $2::date AND o.account_id IS NOT NULL";
  const text =
    kind === "locations"
      ? `WITH ${hubspotIndustryCte()}
         SELECT
           COALESCE(NULLIF(btrim(MAX(a.name)), ''), 'Unnamed account') AS name,
           NULLIF(btrim(MAX(a.address)), '') AS address,
           NULLIF(btrim(MAX(a.region)), '') AS state,
           COALESCE(SUM(o.revenue), 0) AS revenue
         FROM orders o
         LEFT JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND ${window}
           AND ${where}
         GROUP BY o.account_id
         ORDER BY revenue DESC, 1`
      : `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()}
         SELECT
           COALESCE(NULLIF(btrim(MAX(parent.name)), ''), NULLIF(btrim(MAX(a.chain_name)), ''), NULLIF(btrim(MAX(a.name)), ''), 'Unnamed account') AS name,
           COUNT(DISTINCT a.id)::int AS location_count,
           COALESCE(SUM(o.revenue), 0) AS revenue
         FROM orders o
         LEFT JOIN accounts a ON a.id = o.account_id
         ${accountRootJoinSql("a")}
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND ${window}
           AND ${where}
         GROUP BY ${accountRollupKeySql("a")}
         ORDER BY revenue DESC, 1`;
  return { text, params };
}

export async function loadDirectActivityList(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  today: string,
  kind: DirectActivityKind,
  days: DirectActivityDays,
): Promise<DirectActivityRow[]> {
  const statement = directActivityStatement(organizationId, region, today, kind, days);
  const rows = asRows(await sql.query(statement.text, statement.params));
  return rows.map((row) => ({
    name: text(row.name) || "Unnamed account",
    city: kind === "locations" ? cityFromAccountAddress(text(row.address) || null) : null,
    state: kind === "locations" ? text(row.state) || null : null,
    revenue: num(row.revenue),
    locationCount: kind === "accounts" ? num(row.location_count) : null,
  }));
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
