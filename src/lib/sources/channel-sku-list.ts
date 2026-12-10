import type { Sql } from "@/lib/db";
import { partnerFilterSql } from "@/lib/sources/dsd-model";
import { dateWindow } from "@/lib/sources/distributor-through-queries";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { storeRegionSql } from "@/lib/sources/landed-state";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";
import type { RegionKey } from "@/lib/sources/sales-overview-model";
import type { DistributorChannel } from "@/lib/sources/sales-to-through";

export type ChannelSkuRow = {
  sku: string;
  name: string;
  revenue: number;
  locations: number;
};

/** Same distinct SKUs as the SKUs carried card. Not called during page load. */
export function channelSkuStatement(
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
  const text = `SELECT
         l.sku AS sku,
         COALESCE(MAX(NULLIF(btrim(l.product_type), '')), '') AS title,
         SUM(COALESCE(l.revenue, 0)) AS revenue,
         COUNT(DISTINCT o.account_id) FILTER (WHERE o.account_id IS NOT NULL)::int AS locations
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${channelThroughPredicate(channel)}
         AND ${current}
         AND l.sku IS NOT NULL
         AND btrim(l.sku) <> ''
         ${regionSql}
         ${partnerSql}
       GROUP BY l.sku
       ORDER BY revenue DESC, l.sku`;
  return { text, params };
}

export async function loadChannelSkuList(
  sql: Sql,
  organizationId: string,
  channel: DistributorChannel,
  region: RegionKey,
  from: string | null,
  to: string | null,
  partner: string | null,
): Promise<ChannelSkuRow[]> {
  const statement = channelSkuStatement(organizationId, channel, region, from, to, partner);
  const [rows, names] = await Promise.all([
    sql.query(statement.text, statement.params),
    loadSkuDisplayMap(sql, organizationId),
  ]);
  return asRows(rows).map((row) => {
    const sku = text(row.sku);
    return {
      sku,
      name: resolveSkuDisplayName(sku, text(row.title), names),
      revenue: num(row.revenue),
      locations: num(row.locations),
    };
  });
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
