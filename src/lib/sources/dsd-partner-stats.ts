import type { Sql } from "@/lib/db";
import { dsdThroughPredicate } from "@/lib/sources/dsd-model";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";

export type PartnerCommerce = {
  ytdRevenue: number;
  skuCount: number;
  activeAccounts: number;
};

export type PartnerStatRow = PartnerCommerce & { key: string };

const EMPTY: PartnerCommerce = { ytdRevenue: 0, skuCount: 0, activeAccounts: 0 };

export async function loadDsdPartnerStats(sql: Sql, organizationId: string, today: string): Promise<PartnerStatRow[]> {
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const activeFrom = addDays(today, -90);
  const rows = asRows(
    await sql.query(
      `WITH scoped AS (
         SELECT o.id, lower(btrim(COALESCE(o.partner, ''))) AS partner_key, o.revenue, o.account_id, o.ship_date
         FROM orders o
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${dsdThroughPredicate()}
       ),
       money AS (
         SELECT partner_key,
                COALESCE(SUM(revenue) FILTER (WHERE ship_date >= $2::date AND ship_date <= $3::date), 0) AS ytd_revenue,
                COUNT(DISTINCT account_id) FILTER (
                  WHERE account_id IS NOT NULL AND ship_date >= $4::date AND ship_date <= $3::date
                )::int AS active_accounts
         FROM scoped
         GROUP BY partner_key
       ),
       skus AS (
         SELECT s.partner_key, COUNT(DISTINCT NULLIF(btrim(l.sku), ''))::int AS sku_count
         FROM scoped s
         JOIN order_lines l ON l.order_id = s.id
         WHERE s.ship_date >= $2::date
           AND s.ship_date <= $3::date
           AND COALESCE(l.revenue, 0) > 0
         GROUP BY s.partner_key
       )
       SELECT m.partner_key, m.ytd_revenue, m.active_accounts, COALESCE(sk.sku_count, 0) AS sku_count
       FROM money m
       LEFT JOIN skus sk ON sk.partner_key = m.partner_key`,
      [organizationId, yearStart, today, activeFrom],
    ),
  );
  return rows.map((row) => ({
    key: text(row.partner_key),
    ytdRevenue: num(row.ytd_revenue),
    skuCount: num(row.sku_count),
    activeAccounts: num(row.active_accounts),
  }));
}

/** Match HubSpot distributor name or slug onto `orders.partner`. */
export function partnerCommerce(partner: { slug: string | null; name: string }, rows: PartnerStatRow[]): PartnerCommerce {
  const index = new Map<string, PartnerCommerce>();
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
    if (hit) return { ytdRevenue: hit.ytdRevenue, skuCount: hit.skuCount, activeAccounts: hit.activeAccounts };
  }
  return EMPTY;
}

function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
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
