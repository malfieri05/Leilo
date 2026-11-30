import type { Sql } from "@/lib/db";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { NON_REVENUE_TAG_REGEX } from "@/lib/sources/revenue-classification";
import { REVENUE_ORDER_SOURCE } from "@/lib/sources/revenue";
import { addDays } from "@/lib/sources/sales-overview-model";

export type DoorSkuRow = { sku: string; revenue: number };

export type DoorCommerceSnapshot = {
  periodLabel: string;
  revenue: number;
  skus: DoorSkuRow[];
};

export async function loadAccountCommerceMap(
  sql: Sql,
  organizationId: string,
  from: string,
  to: string,
): Promise<Map<string, DoorCommerceSnapshot>> {
  const periodLabel = "Last 12 months";
  const cached = await commerceFromReadModel(sql, organizationId, from, to, periodLabel);
  if (cached) return cached;
  const [totals, skuRows] = await Promise.all([
    asRows(
      await sql.query(
        `SELECT o.account_id::text AS account_id, COALESCE(SUM(o.revenue), 0)::float AS revenue
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND o.account_id IS NOT NULL
           AND o.source = $2
           AND o.revenue > 0
           AND NOT (o.tags ~* $3)
           AND o.ship_date >= $4::date
           AND o.ship_date <= $5::date
           ${excludeDistributorAccountSql("a.name")}
         GROUP BY o.account_id`,
        [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX, from, to],
      ),
    ),
    asRows(
      await sql.query(
        `WITH line_rev AS (
           SELECT
             o.account_id,
             COALESCE(NULLIF(btrim(l.sku), ''), 'No SKU') AS sku,
             SUM(COALESCE(l.revenue, 0))::float AS revenue
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           JOIN order_lines l ON l.order_id = o.id
           WHERE o.organization_id = $1
             AND o.source = $2
             AND o.revenue > 0
             AND NOT (o.tags ~* $3)
             AND o.ship_date >= $4::date
             AND o.ship_date <= $5::date
             ${excludeDistributorAccountSql("a.name")}
           GROUP BY o.account_id, 2
         ),
         ranked AS (
           SELECT account_id, sku, revenue,
             ROW_NUMBER() OVER (PARTITION BY account_id ORDER BY revenue DESC, sku) AS rn
           FROM line_rev
           WHERE revenue > 0
         )
         SELECT account_id::text AS account_id, sku, revenue
         FROM ranked
         WHERE rn <= 6`,
        [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX, from, to],
      ),
    ),
  ]);

  const skusByAccount = new Map<string, DoorSkuRow[]>();
  for (const row of skuRows) {
    const id = text(row.account_id);
    if (!id) continue;
    const list = skusByAccount.get(id) ?? [];
    list.push({ sku: text(row.sku), revenue: num(row.revenue) });
    skusByAccount.set(id, list);
  }

  const map = new Map<string, DoorCommerceSnapshot>();
  for (const row of totals) {
    const id = text(row.account_id);
    if (!id) continue;
    const revenue = num(row.revenue);
    if (revenue <= 0 && !skusByAccount.has(id)) continue;
    map.set(id, {
      periodLabel,
      revenue,
      skus: skusByAccount.get(id) ?? [],
    });
  }

  for (const [id, skus] of skusByAccount) {
    if (map.has(id)) continue;
    const revenue = skus.reduce((sum, item) => sum + item.revenue, 0);
    if (revenue <= 0) continue;
    map.set(id, { periodLabel, revenue, skus });
  }

  return map;
}

async function commerceFromReadModel(
  sql: Sql,
  organizationId: string,
  from: string,
  to: string,
  periodLabel: string,
) {
  if (from !== addDays(to, -365)) return null;
  let rows: Record<string, unknown>[] = [];
  try {
    rows = asRows(
      await sql.query(
        `SELECT account_id::text AS account_id, revenue_365::float AS revenue, top_skus
         FROM account_commerce
         WHERE organization_id = $1`,
        [organizationId],
      ),
    );
  } catch {
    return null;
  }
  if (rows.length === 0) return null;
  const map = new Map<string, DoorCommerceSnapshot>();
  for (const row of rows) {
    const id = text(row.account_id);
    const skus = parseSkus(row.top_skus);
    const revenue = num(row.revenue);
    if (!id || (revenue <= 0 && skus.length === 0)) continue;
    map.set(id, { periodLabel, revenue, skus });
  }
  return map;
}

function parseSkus(value: unknown): DoorSkuRow[] {
  const parsed = typeof value === "string" ? safeJson(value) : value;
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const row = item as { sku?: unknown; revenue?: unknown };
      return { sku: text(row.sku), revenue: num(row.revenue) };
    })
    .filter((item) => item.sku && item.revenue > 0);
}

function safeJson(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}