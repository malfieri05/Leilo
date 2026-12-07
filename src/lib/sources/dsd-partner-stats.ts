import type { Sql } from "@/lib/db";
import { dsdThroughPredicate } from "@/lib/sources/dsd-model";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";
import { HUBSPOT_ORDER_SOURCE } from "@/lib/sources/hubspot-sales-segment";

export type PartnerCommerce = {
  salesTo: number;
  salesThrough: number;
  accountCount: number;
  skus: string[];
};

export type PartnerStatRow = {
  key: string;
  salesThrough: number;
  accountCount: number;
  skus: string[];
};

export type PartnerToRow = { key: string; salesTo: number };

export type PartnerStatsBundle = { through: PartnerStatRow[]; to: PartnerToRow[] };

const EMPTY: PartnerCommerce = { salesTo: 0, salesThrough: 0, accountCount: 0, skus: [] };

export async function loadDsdPartnerStats(sql: Sql, organizationId: string): Promise<PartnerStatsBundle> {
  const [through, to] = await Promise.all([loadThroughStats(sql, organizationId), loadToStats(sql, organizationId)]);
  return { through, to };
}

async function loadThroughStats(sql: Sql, organizationId: string): Promise<PartnerStatRow[]> {
  const rows = asRows(
    await sql.query(
      `WITH scoped AS (
         SELECT o.id, lower(btrim(COALESCE(o.partner, ''))) AS partner_key, o.revenue, o.account_id
         FROM orders o
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${dsdThroughPredicate()}
       ),
       money AS (
         SELECT partner_key,
                COALESCE(SUM(revenue), 0) AS sales_through,
                COUNT(DISTINCT account_id) FILTER (WHERE account_id IS NOT NULL)::int AS account_count
         FROM scoped
         GROUP BY partner_key
       ),
       skus AS (
         SELECT s.partner_key, NULLIF(btrim(l.sku), '') AS sku, SUM(COALESCE(l.revenue, 0)) AS revenue
         FROM scoped s
         JOIN order_lines l ON l.order_id = s.id
         WHERE NULLIF(btrim(l.sku), '') IS NOT NULL
           AND COALESCE(l.revenue, 0) > 0
         GROUP BY s.partner_key, 2
       )
       SELECT m.partner_key,
              m.sales_through,
              m.account_count,
              COALESCE((
                SELECT json_agg(sk.sku ORDER BY sk.revenue DESC, sk.sku)
                FROM skus sk
                WHERE sk.partner_key = m.partner_key
              ), '[]'::json) AS skus
       FROM money m`,
      [organizationId],
    ),
  );
  return rows.map((row) => ({
    key: text(row.partner_key),
    salesThrough: num(row.sales_through),
    accountCount: num(row.account_count),
    skus: skuList(row.skus),
  }));
}

async function loadToStats(sql: Sql, organizationId: string): Promise<PartnerToRow[]> {
  const rows = asRows(
    await sql.query(
      `SELECT lower(btrim(a.name)) AS name_key, COALESCE(SUM(o.revenue), 0) AS sales_to
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.source = $2
         AND o.ordering_method = 'DSD'
         AND o.direction = 'to'
         AND COALESCE(o.revenue, 0) > 0
       GROUP BY 1`,
      [organizationId, HUBSPOT_ORDER_SOURCE],
    ),
  );
  return rows.map((row) => ({ key: text(row.name_key), salesTo: num(row.sales_to) }));
}

/** Match HubSpot distributor name or slug onto through `orders.partner` and sales-to company names. */
export function partnerCommerce(
  partner: { slug: string | null; name: string },
  stats: PartnerStatsBundle,
): PartnerCommerce {
  const through = matchThrough(partner, stats.through);
  return {
    salesTo: matchTo(partner, stats.to),
    salesThrough: through?.salesThrough ?? 0,
    accountCount: through?.accountCount ?? 0,
    skus: through?.skus ?? [],
  };
}

function matchThrough(partner: { slug: string | null; name: string }, rows: PartnerStatRow[]) {
  const index = new Map<string, PartnerStatRow>();
  for (const row of rows) {
    if (!row.key) continue;
    index.set(row.key, row);
    index.set(normalizePartnerName(row.key), row);
  }
  const keys = [partner.slug, normalizePartnerName(partner.name), normalizePartnerName(partner.slug ?? "")].filter(
    (key): key is string => Boolean(key),
  );
  for (const key of keys) {
    const hit = index.get(key) ?? index.get(key.toLowerCase());
    if (hit) return hit;
  }
  return null;
}

function matchTo(partner: { slug: string | null; name: string }, rows: PartnerToRow[]) {
  const slug = partner.slug ?? normalizePartnerName(partner.name);
  const nameKey = partner.name.trim().toLowerCase();
  let matched = 0;
  for (const row of rows) {
    if (!row.key) continue;
    if (row.key === nameKey || (slug && normalizePartnerName(row.key) === slug)) matched += row.salesTo;
  }
  return matched;
}

function skuList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
  if (typeof value === "string") {
    try {
      return skuList(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return [];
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
