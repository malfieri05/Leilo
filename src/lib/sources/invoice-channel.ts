import type { Sql } from "@/lib/db";
import { hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import { shipStateRegionSql } from "@/lib/sources/landed-state";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export type InvoiceChannel = "Direct" | "KEHE" | "DSD" | "UNFI";

export function invoiceChannelWhere(channel: InvoiceChannel, region: RegionKey, params: unknown[]) {
  return `o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = '${channel}' ${shipStateRegionSql(region, params)}`;
}

export async function invoiceChannelRevenue(
  sql: Sql,
  organizationId: string,
  channel: InvoiceChannel,
  region: RegionKey,
  period: ResolvedPeriod,
) {
  const params: unknown[] = [organizationId];
  const where = invoiceChannelWhere(channel, region, params);
  const current = window("o.ship_date", period.from, period.to, params);
  const prior = window("o.ship_date", period.compareFrom, period.compareTo, params);
  const result = await sql.query(
    `SELECT
       COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
       COALESCE(SUM(o.revenue) FILTER (WHERE ${prior}), 0) AS prior_revenue
     FROM orders o
     LEFT JOIN accounts a ON a.id = o.account_id
     WHERE o.organization_id = $1
       AND ${where}`,
    params,
  );
  const row = (Array.isArray(result) ? result[0] : {}) as Record<string, unknown>;
  const revenue = Number(row.revenue ?? 0);
  const priorRevenue = Number(row.prior_revenue ?? 0);
  return {
    revenue: Number.isFinite(revenue) ? revenue : 0,
    priorRevenue: Number.isFinite(priorRevenue) ? priorRevenue : 0,
  };
}

function window(column: string, from: string | null, to: string | null, params: unknown[]) {
  if (!from || !to) return "TRUE";
  params.push(from, to);
  return `${column} >= $${params.length - 1}::date AND ${column} <= $${params.length}::date`;
}
