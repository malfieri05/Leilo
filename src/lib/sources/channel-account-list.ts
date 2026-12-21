import { accountRollupKeySql, accountRootJoinSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import type { Sql } from "@/lib/db";
import { partnerFilterSql } from "@/lib/sources/dsd-model";
import { dateWindow } from "@/lib/sources/distributor-through-queries";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { storeRegionSql } from "@/lib/sources/landed-state";
import type { RegionKey } from "@/lib/sources/sales-overview-model";
import type { DistributorChannel } from "@/lib/sources/sales-to-through";

export type ChannelAccountRow = {
  name: string;
  revenue: number;
  locationCount: number;
};

/** Same channel, region, partner, and period as the Accounts card. Not called during page load. */
export function channelAccountStatement(
  organizationId: string,
  channel: DistributorChannel,
  region: RegionKey,
  from: string | null,
  to: string | null,
  partner: string | null,
) {
  const params: unknown[] = [organizationId];
  const regionSql = storeRegionSql(region, params);
  const partnerSql = channel === "DSD" ? partnerFilterSql(partner, params) : "";
  const current = dateWindow("o.ship_date", from, to, params);
  const text = `WITH ${accountRootsCte()}
       SELECT
         COALESCE(NULLIF(btrim(MAX(parent.name)), ''), NULLIF(btrim(MAX(a.chain_name)), ''), NULLIF(btrim(MAX(a.name)), ''), 'Unnamed account') AS name,
         COUNT(DISTINCT a.id)::int AS location_count,
         COALESCE(SUM(o.revenue), 0) AS revenue
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       ${accountRootJoinSql("a")}
       WHERE o.organization_id = $1
         AND ${channelThroughPredicate(channel)}
         AND ${current}
         AND o.account_id IS NOT NULL
         ${regionSql}
         ${partnerSql}
       GROUP BY ${accountRollupKeySql("a")}
       ORDER BY revenue DESC, 1`;
  return { text, params };
}

export async function loadChannelAccountList(
  sql: Sql,
  organizationId: string,
  channel: DistributorChannel,
  region: RegionKey,
  from: string | null,
  to: string | null,
  partner: string | null,
): Promise<ChannelAccountRow[]> {
  const statement = channelAccountStatement(organizationId, channel, region, from, to, partner);
  const rows = asRows(await sql.query(statement.text, statement.params));
  return rows.map((row) => ({
    name: text(row.name) || "Unnamed account",
    revenue: num(row.revenue),
    locationCount: num(row.location_count),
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
