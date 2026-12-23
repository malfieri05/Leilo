import { dataGeneration } from "@/lib/data-generation";
import { cacheLife, cacheTag } from "next/cache";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError } from "@/lib/db";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { fillRate } from "@/lib/sources/kehe-model";
import { keheFillOrderSql } from "@/lib/sources/kehe-fill";
import { shiftYears } from "@/lib/sources/sales-overview-model";

export type ChainAccountCard = {
  accountId: string;
  hubspotExternalId: string | null;
  name: string;
  revenueAllTime: number;
  revenueYtd: number;
  revenueYtdPrior: number;
  revenuePrior90d: number;
  firstOrderDate: string | null;
  locationCount: number;
  /** Total revenue ÷ months since first order ÷ location count. */
  avgMonthlyRevPerLocation: number | null;
  customerType: string | null;
  industryType: string;
  fillRatePrior30d: number | null;
  yoyRevenuePct: number | null;
};

export type ChainAccountsReport =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "ready"; chains: ChainAccountCard[]; today: string; ytdFrom: string };

/** HubSpot retailer sales on Direct + through KEHE / DSD / UNFI. */
const CHAIN_PAID = `o.source = 'hubspot'
  AND o.ship_date IS NOT NULL
  AND COALESCE(o.revenue, 0) > 0
  AND (
    (o.ordering_method = 'Direct' AND o.direction = 'direct' AND o.exclude_from_direct = false)
    OR (o.ordering_method IN ('KEHE', 'DSD', 'UNFI') AND o.direction = 'through')
  )`;

export async function loadChainAccounts(today: string): Promise<ChainAccountsReport> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return await cachedChainAccounts(today);
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedChainAccounts(today: string): Promise<Extract<ChainAccountsReport, { state: "ready" }>> {
  return dataGeneration().then((generation) => cachedChainAccountsFor(generation, today));
}

async function cachedChainAccountsFor(generation: number, today: string): Promise<Extract<ChainAccountsReport, { state: "ready" }>> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);

  const sql = getSql();
  if (!sql) return { state: "ready", chains: [], today, ytdFrom: `${today.slice(0, 4)}-01-01` };
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);

  const ytdFrom = `${today.slice(0, 4)}-01-01`;
  const ytdPriorFrom = shiftYears(ytdFrom, -1);
  const ytdPriorTo = shiftYears(today, -1);
  const prior90From = addDays(today, -90);
  const fillFrom = addDays(today, -30);

  const [revenueRows, fillRows] = await Promise.all([
    sql.query(
        `WITH ${accountRootsCte()},
         parents AS (
           SELECT
             p.id,
             p.name,
             p.external_id,
             NULLIF(btrim(p.customer_type), '') AS customer_type,
             COALESCE(
               NULLIF(btrim(p.industry_type), ''),
               (
                 SELECT NULLIF(btrim(c.industry_type), '')
                 FROM accounts c
                 WHERE c.organization_id = p.organization_id
                   AND c.parent_account_id = p.id
                   AND NULLIF(btrim(c.industry_type), '') IS NOT NULL
                 GROUP BY 1
                 ORDER BY COUNT(*) DESC, 1
                 LIMIT 1
               ),
               ''
             ) AS industry_type
           FROM accounts p
           WHERE p.organization_id = $1
             AND p.source = 'hubspot'
             AND EXISTS (
               SELECT 1
               FROM accounts c
               WHERE c.organization_id = p.organization_id
                 AND c.parent_account_id = p.id
             )
         ),
         locations AS (
           SELECT
             p.id AS parent_id,
             COUNT(*)::int AS location_count
           FROM parents p
           JOIN accounts c
             ON c.organization_id = $1
            AND ${accountRootSql("c")} = p.id
            AND c.id <> p.id
           GROUP BY p.id
         ),
         order_stats AS (
           SELECT
             p.id AS parent_id,
             COALESCE(SUM(o.revenue), 0) AS revenue_all_time,
             COALESCE(SUM(o.revenue) FILTER (WHERE o.ship_date >= $2::date AND o.ship_date <= $3::date), 0) AS revenue_ytd,
             COALESCE(SUM(o.revenue) FILTER (WHERE o.ship_date >= $4::date AND o.ship_date <= $5::date), 0) AS revenue_ytd_prior,
             COALESCE(SUM(o.revenue) FILTER (WHERE o.ship_date >= $6::date AND o.ship_date <= $3::date), 0) AS revenue_prior_90d,
             MIN(o.ship_date)::text AS first_order_date,
             BOOL_OR(a.id = p.id) AS parent_orders
           FROM parents p
           JOIN accounts a
             ON a.organization_id = $1
            AND ${accountRootSql("a")} = p.id
           JOIN orders o ON o.account_id = a.id AND o.organization_id = $1
           WHERE ${CHAIN_PAID}
           GROUP BY p.id
         )
         SELECT
           p.id::text AS account_id,
           p.external_id,
           p.name,
           p.customer_type,
           p.industry_type,
           -- A parent that orders is also one of its own locations.
           (COALESCE(l.location_count, 0) + CASE WHEN COALESCE(s.parent_orders, false) THEN 1 ELSE 0 END)::int AS location_count,
           COALESCE(s.revenue_all_time, 0)::float8 AS revenue_all_time,
           COALESCE(s.revenue_ytd, 0)::float8 AS revenue_ytd,
           COALESCE(s.revenue_ytd_prior, 0)::float8 AS revenue_ytd_prior,
           COALESCE(s.revenue_prior_90d, 0)::float8 AS revenue_prior_90d,
           s.first_order_date
         FROM parents p
         LEFT JOIN locations l ON l.parent_id = p.id
         LEFT JOIN order_stats s ON s.parent_id = p.id
         ORDER BY COALESCE(s.revenue_ytd, 0) DESC, p.name ASC`,
        [organizationId, ytdFrom, today, ytdPriorFrom, ytdPriorTo, prior90From],
      ).then(asRows),
    sql.query(
        `WITH ${accountRootsCte()}
       SELECT
           ${accountRootSql("a")}::text AS parent_id,
           SUM(o.product_ordered)::float8 AS ordered,
           SUM(COALESCE(o.product_shipped, 0))::float8 AS shipped
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND ${keheFillOrderSql()}
           AND o.report_week >= $2::date
           AND o.report_week <= $3::date
           AND ${accountRootSql("a")} IS DISTINCT FROM a.id
         GROUP BY ${accountRootSql("a")}`,
        [organizationId, fillFrom, today],
      ).then(asRows),
  ]);

  const fillByParent = new Map(
    fillRows.map((row) => {
      const ordered = num(row.ordered);
      const shipped = num(row.shipped);
      return [text(row.parent_id), fillRate(shipped, ordered)] as const;
    }),
  );

  const chains: ChainAccountCard[] = revenueRows.map((row) => {
    const revenueYtd = num(row.revenue_ytd);
    const revenueYtdPrior = num(row.revenue_ytd_prior);
    const revenueAllTime = num(row.revenue_all_time);
    const firstOrderDate = text(row.first_order_date) || null;
    const locationCount = Math.max(0, Math.round(num(row.location_count)));
    return {
      accountId: text(row.account_id),
      hubspotExternalId: text(row.external_id) || null,
      name: text(row.name) || "Unnamed chain",
      revenueAllTime,
      revenueYtd,
      revenueYtdPrior,
      revenuePrior90d: num(row.revenue_prior_90d),
      firstOrderDate,
      locationCount,
      avgMonthlyRevPerLocation: avgMonthlyRevPerLocation(revenueAllTime, firstOrderDate, today, locationCount),
      customerType: text(row.customer_type) || null,
      industryType: text(row.industry_type) || "Needs a type",
      fillRatePrior30d: fillByParent.get(text(row.account_id)) ?? null,
      yoyRevenuePct: revenueYtdPrior > 0 ? (revenueYtd - revenueYtdPrior) / revenueYtdPrior : null,
    };
  });

  return { state: "ready", chains, today, ytdFrom };
}

/** Total revenue ÷ months since first order ÷ locations. */
function avgMonthlyRevPerLocation(
  revenueAllTime: number,
  firstOrderDate: string | null,
  today: string,
  locationCount: number,
) {
  if (revenueAllTime <= 0 || locationCount <= 0 || !firstOrderDate) return null;
  const months = monthsSinceInclusive(firstOrderDate, today);
  if (months == null || months <= 0) return null;
  return revenueAllTime / months / locationCount;
}

function monthsSinceInclusive(fromIso: string, toIso: string) {
  const from = fromIso.slice(0, 10).split("-").map(Number);
  const to = toIso.slice(0, 10).split("-").map(Number);
  if (from.length < 2 || to.length < 2 || from.some((n) => !Number.isFinite(n)) || to.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [fy, fm] = from;
  const [ty, tm] = to;
  return Math.max(1, (ty - fy) * 12 + (tm - fm) + 1);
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

function text(value: unknown) {
  return String(value ?? "").trim();
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}
