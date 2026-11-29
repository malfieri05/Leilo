import type { Sql } from "@/lib/db";
import { retailerRevenueOrderSql } from "@/lib/sources/account-status";
import { NON_REVENUE_TAG_REGEX } from "@/lib/sources/revenue-classification";
import { regionStates, type SalesQuery } from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";

export type CohortWindowId = "12" | "24";

export type CohortWindowStats = {
  id: CohortWindowId;
  from: string;
  to: string;
  cohortSize: number;
  secondOrMore: number;
  thirdOrMore: number;
};

export type FirstBuyCohorts = {
  twelve: CohortWindowStats;
  twentyFour: CohortWindowStats;
};

/** Calendar-month shift. Day clamps to the last day of the target month. */
export function shiftMonths(iso: string, months: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
  const resolvedDay = Math.min(day, lastDay);
  const y = cursor.getUTCFullYear();
  const m = String(cursor.getUTCMonth() + 1).padStart(2, "0");
  const d = String(resolvedDay).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** First purchase fell in [today − months, today − 3 months], inclusive. */
export function cohortWindowBounds(today: string, monthsBack: 12 | 24) {
  return {
    from: shiftMonths(today, -monthsBack),
    to: shiftMonths(today, -3),
  };
}

export function repurchaseShares(cohortSize: number, secondOrMore: number, thirdOrMore: number) {
  if (cohortSize <= 0) return { secondOrMore: null as number | null, thirdOrMore: null as number | null };
  return {
    secondOrMore: secondOrMore / cohortSize,
    thirdOrMore: thirdOrMore / cohortSize,
  };
}

export async function loadFirstBuyCohorts(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  today: string,
): Promise<FirstBuyCohorts> {
  const twelve = cohortWindowBounds(today, 12);
  const twentyFour = cohortWindowBounds(today, 24);
  const params: unknown[] = [organizationId, NON_REVENUE_TAG_REGEX, twelve.from, twelve.to, twentyFour.from];
  const region = accountRegion(query.region, params);
  const paid = retailerRevenueOrderSql("$2");
  const rows = asRows(
    await sql.query(
      `WITH firsts AS (
         SELECT
           a.id,
           MIN(o.ship_date)::date AS first_ship,
           COUNT(*)::int AS lifetime_orders
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND a.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${paid}
           ${region}
           ${excludeDistributorAccountSql("a.name")}
         GROUP BY a.id
       )
       SELECT
         COUNT(*) FILTER (WHERE first_ship >= $3::date AND first_ship <= $4::date)::int AS n12,
         COUNT(*) FILTER (
           WHERE first_ship >= $3::date AND first_ship <= $4::date AND lifetime_orders >= 2
         )::int AS second12,
         COUNT(*) FILTER (
           WHERE first_ship >= $3::date AND first_ship <= $4::date AND lifetime_orders >= 3
         )::int AS third12,
         COUNT(*) FILTER (WHERE first_ship >= $5::date AND first_ship <= $4::date)::int AS n24,
         COUNT(*) FILTER (
           WHERE first_ship >= $5::date AND first_ship <= $4::date AND lifetime_orders >= 2
         )::int AS second24,
         COUNT(*) FILTER (
           WHERE first_ship >= $5::date AND first_ship <= $4::date AND lifetime_orders >= 3
         )::int AS third24
       FROM firsts`,
      params,
    ),
  );
  const row = rows[0] ?? {};
  return {
    twelve: {
      id: "12",
      from: twelve.from,
      to: twelve.to,
      cohortSize: num(row.n12),
      secondOrMore: num(row.second12),
      thirdOrMore: num(row.third12),
    },
    twentyFour: {
      id: "24",
      from: twentyFour.from,
      to: twentyFour.to,
      cohortSize: num(row.n24),
      secondOrMore: num(row.second24),
      thirdOrMore: num(row.third24),
    },
  };
}

function accountRegion(region: SalesQuery["region"], params: unknown[]) {
  const states = regionStates(region);
  if (!states) return "";
  const slots = states
    .map((state) => {
      params.push(state);
      return `$${params.length}`;
    })
    .join(", ");
  return `AND upper(btrim(a.region)) IN (${slots})`;
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}
