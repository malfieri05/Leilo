import type { Sql } from "@/lib/db";
import { KEHE_PIPELINE_ID, KEHE_SHIPPED_STAGE, KEHE_UNFILLED_STAGE } from "@/lib/sources/hubspot-order-map";
import {
  buildKeheFill,
  STREAK_GAP_DAYS,
  ZERO_SHIPPED,
  type KeheStoreTotals,
  type KeheWeekTotals,
} from "@/lib/sources/kehe-fill-model";
import { storeRegionSql } from "@/lib/sources/landed-state";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

/** HubSpot `#K-` through orders, including $0 shipped. Not the revenue predicate. */
export function keheFillOrderSql(alias = "o") {
  return `${alias}.source = 'hubspot'
    AND ${alias}.direction = 'through'
    AND ${alias}.ordering_method = 'KEHE'
    AND (${alias}.pipeline_id IS NULL OR ${alias}.pipeline_id = '${KEHE_PIPELINE_ID}')
    AND (${alias}.pipeline_stage IS NULL OR ${alias}.pipeline_stage IN ('${KEHE_SHIPPED_STAGE}', '${KEHE_UNFILLED_STAGE}'))
    AND ${alias}.report_week IS NOT NULL
    AND COALESCE(${alias}.product_ordered, 0) > 0`;
}

/** Fill totals by week (every week) and by store (the period), added up in the database. */
export async function loadKeheFill(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  storeId: string | null,
) {
  const params: unknown[] = [organizationId];
  const regionSql = storeRegionSql(region, params);
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const from = bind(period.from);
  const to = bind(period.to);
  const inPeriod = `(${from}::date IS NULL OR report_week >= ${from}::date) AND (${to}::date IS NULL OR report_week <= ${to}::date)`;
  const store = bind(storeId);
  const row = asRows(
    await sql.query(
      `WITH store_week AS (
         SELECT o.account_id, o.report_week,
                SUM(o.product_ordered) AS ordered,
                SUM(COALESCE(o.product_shipped, 0)) AS shipped
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND ${keheFillOrderSql()}
           ${regionSql}
         GROUP BY o.account_id, o.report_week
       ),
       weeks AS (
         SELECT report_week::text AS week, SUM(ordered) AS ordered, SUM(shipped) AS shipped
         FROM store_week GROUP BY report_week
       ),
       zero_week AS (
         SELECT account_id, report_week - LAG(report_week) OVER (PARTITION BY account_id ORDER BY report_week) AS gap
         FROM store_week
         WHERE ${inPeriod} AND shipped <= ${ZERO_SHIPPED}
       ),
       zeros AS (
         SELECT account_id, COUNT(*)::int AS zero_weeks, COALESCE(BOOL_OR(gap <= ${STREAK_GAP_DAYS}), false) AS zero_streak
         FROM zero_week GROUP BY account_id
       ),
       period_store AS (
         SELECT account_id, SUM(ordered) AS ordered, SUM(shipped) AS shipped
         FROM store_week WHERE ${inPeriod} GROUP BY account_id
       ),
       stores AS (
         SELECT a.id::text AS account_id, a.external_id, a.name, a.industry_type, a.owner_name, a.region,
                a.parent_account_id::text AS parent_account_id, a.chain_name, parent.name AS parent_name,
                s.ordered, s.shipped, COALESCE(z.zero_weeks, 0) AS zero_weeks, COALESCE(z.zero_streak, false) AS zero_streak
         FROM period_store s
         JOIN accounts a ON a.id = s.account_id
         LEFT JOIN accounts parent ON parent.id = a.parent_account_id
         LEFT JOIN zeros z ON z.account_id = s.account_id
       )
       SELECT (SELECT json_agg(row_to_json(w) ORDER BY w.week) FROM weeks w) AS weeks,
              (SELECT json_agg(row_to_json(s) ORDER BY s.name, s.account_id) FROM stores s) AS stores,
              (SELECT row_to_json(x) FROM (
                 SELECT a.id::text AS account_id, a.external_id, a.name,
                        (SELECT json_agg(json_build_object('week', w.report_week::text, 'ordered', w.ordered, 'shipped', w.shipped) ORDER BY w.report_week)
                         FROM store_week w WHERE w.account_id = a.id AND ${inPeriod}) AS weeks
                 FROM accounts a
                 WHERE a.id::text = ${store}::text AND a.id IN (SELECT account_id FROM store_week)
               ) x) AS store`,
      params,
    ),
  )[0];
  const picked = row?.store as Record<string, unknown> | null | undefined;
  return buildKeheFill(
    {
      weeks: asRows(row?.weeks).map(mapWeek),
      stores: asRows(row?.stores).map(mapStore),
      store: picked
        ? {
            accountId: text(picked.account_id),
            name: text(picked.name) || "Unnamed store",
            externalId: text(picked.external_id),
            weeks: asRows(picked.weeks).map(mapWeek),
          }
        : null,
    },
    period,
    today,
  );
}

function mapWeek(row: Record<string, unknown>): KeheWeekTotals {
  return { week: text(row.week).slice(0, 10), ordered: num(row.ordered), shipped: num(row.shipped) };
}

function mapStore(row: Record<string, unknown>): KeheStoreTotals {
  return {
    accountId: text(row.account_id),
    externalId: text(row.external_id),
    name: text(row.name) || "Unnamed store",
    industryType: text(row.industry_type) || null,
    ownerName: text(row.owner_name) || null,
    state: text(row.region) || null,
    parentAccountId: text(row.parent_account_id) || null,
    chainName: text(row.chain_name) || null,
    parentName: text(row.parent_name) || null,
    ordered: num(row.ordered),
    shipped: num(row.shipped),
    zeroWeeks: num(row.zero_weeks),
    zeroStreak: row.zero_streak === true,
  };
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
