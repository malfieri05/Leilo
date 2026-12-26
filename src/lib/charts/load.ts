import { dataGeneration } from "@/lib/data-generation";
import { cacheLife, cacheTag } from "next/cache";
import { POD_ACTIVE_DAYS, POD_TYPES } from "@/config/sku-pods";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import {
  cohortBuckets,
  cohortGrain,
  locationFlow,
  monthsBetween,
  type ChartData,
  type FlowStep,
  type Spell,
} from "@/lib/charts/model";
import { asRows, dateOnly, num, str } from "@/lib/directory/db-access";
import { podLineSql } from "@/lib/directory/sku-pods";
import type { LocationRecord } from "@/lib/metric-records-model";
import { packJson, unpackJson } from "@/lib/packed-json";
import { CREDITS_POD_SQL, POD_KIND_SQL, type PodKind } from "@/lib/pods/events";
import { velocityMonths } from "@/lib/pods/velocity-model";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { podOrderWhere } from "@/lib/sources/channel-pods";
import { addDays, type ChannelKey, type RegionKey, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export type ChartScope = {
  region: RegionKey;
  channel: ChannelKey;
  /** DSD partner slug, on the DSD page. */
  partner: string | null;
  from: string | null;
  /** The period end, or today when the period runs past it. */
  to: string;
};

export type ChartResult = { state: "no-database" } | { state: "error"; message: string } | { state: "ready"; data: ChartData };

export function chartScope(input: {
  region: RegionKey;
  channel: ChannelKey;
  partner?: string | null;
  period: Pick<ResolvedPeriod, "from" | "to">;
  today: string;
}): ChartScope {
  const { from, to } = input.period;
  return {
    region: input.region,
    channel: input.channel,
    partner: input.partner ?? null,
    from,
    to: to && to < input.today ? to : input.today,
  };
}

/** The chart band of a sales page. Kept in the shared cache with the sales pages. */
export async function loadCharts(scope: ChartScope): Promise<ChartResult> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return { state: "ready", data: unpackJson(await cachedCharts(scope)) };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedCharts(scope: ChartScope) {
  return dataGeneration().then((generation) => cachedChartsFor(generation, scope));
}

async function cachedChartsFor(generation: number, scope: ChartScope) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  return packJson(await queryCharts(sql, await leiloOrganizationId(sql), scope));
}

/** Where the order went: the ship-to state for Direct (then the company's), the store's own state otherwise. */
const STATE_SQL = `COALESCE(CASE WHEN o.direction = 'direct' THEN NULLIF(o.ship_state_code, '') END, NULLIF(a.state_code, ''), '')`;

/** CTE `scoped`: the page's orders up to the period end. `$1` is the organization. */
function scopedCte(scope: ChartScope, params: unknown[], columns = "") {
  const where = podOrderWhere({ ...scope, from: null, to: null }, params);
  params.push(scope.to);
  return `scoped AS (
      SELECT o.id AS order_id, o.account_id AS loc_id, o.ship_date, o.revenue AS order_revenue${columns}
      FROM orders o LEFT JOIN accounts a ON a.id = o.account_id
      WHERE o.organization_id = $1 AND o.account_id IS NOT NULL AND ${where} AND o.ship_date <= $${params.length}::date
    )`;
}

/** CTE `spells`: each location's unbroken active stretches. `n` is 1 for its first ever. */
const SPELL_CTES = `loc_days AS (SELECT DISTINCT loc_id, ship_date AS day FROM scoped),
    loc_steps AS (
      SELECT loc_id, day, CASE WHEN day - LAG(day) OVER (PARTITION BY loc_id ORDER BY day) <= ${POD_ACTIVE_DAYS} THEN 0 ELSE 1 END AS starts
      FROM loc_days
    ),
    loc_runs AS (SELECT loc_id, day, SUM(starts) OVER (PARTITION BY loc_id ORDER BY day) AS n FROM loc_steps),
    spells AS (
      SELECT loc_id, n, MIN(day) AS gained, MAX(day) + ${POD_ACTIVE_DAYS} AS lost FROM loc_runs GROUP BY loc_id, n
    )`;

export async function queryCharts(sql: Sql, organizationId: string, scope: ChartScope): Promise<ChartData> {
  const [spells, pods, states, cohorts] = await Promise.all([
    loadSpells(sql, organizationId, scope),
    loadPodPoints(sql, organizationId, scope),
    loadStates(sql, organizationId, scope),
    loadCohorts(sql, organizationId, scope),
  ]);
  const first = spells.reduce((min, spell) => (spell.gained < min ? spell.gained : min), scope.to);
  const from = scope.from ?? first;
  return {
    from,
    to: scope.to,
    flow: spells.length ? locationFlow(spells, monthsBetween(from, scope.to)) : [],
    pods,
    states,
    cohorts: cohorts(from),
  };
}

export async function loadSpells(sql: Sql, organizationId: string, scope: ChartScope): Promise<Spell[]> {
  const params: unknown[] = [organizationId];
  const rows = asRows(
    await sql.query(
      `WITH ${scopedCte(scope, params)}, ${SPELL_CTES} SELECT n = 1 AS first, gained::text AS gained, lost::text AS lost FROM spells`,
      params,
    ),
  );
  return rows.map((row) => ({ first: row.first === true, gained: str(row.gained), lost: str(row.lost) }));
}

/**
 * Active PODs at the end of each of the last 12 months. Counted exactly like the POD cards: PODs ordered in a window as
 * long as the selected period, so the last point is the card. All time counts every POD ordered up to that month.
 */
export async function loadPodPoints(sql: Sql, organizationId: string, scope: ChartScope): Promise<ChartData["pods"]> {
  const months = velocityMonths(scope.to).map(({ key, label, from, to }) => ({ key, label, from, to }));
  const windowDays = scope.from ? Math.round((Date.parse(scope.to) - Date.parse(scope.from)) / 86_400_000) : null;
  const params: unknown[] = [organizationId];
  const scoped = scopedCte(scope, params);
  params.push(
    JSON.stringify(months.map((month) => ({ k: month.key, a: windowDays == null ? "1900-01-01" : addDays(month.to, -windowDays), b: month.to }))),
  );
  const rows = asRows(
    await sql.query(
      `WITH ${scoped},
       pl AS (${podLineSql({ orders: "scoped", orgSlot: "$1", keep: ["loc_id", "ship_date"] })}),
       days AS (
         SELECT loc_id, kind, item, day, LEAD(day) OVER (PARTITION BY loc_id, kind, item ORDER BY day) AS next
         FROM (SELECT DISTINCT loc_id, ship_date AS day, ${POD_KIND_SQL} AS kind, COALESCE(flavor, '') AS item FROM pl WHERE ${CREDITS_POD_SQL}) d
       )
       -- The last order of a POD inside the window: one row per POD.
       SELECT m.k, d.kind, COUNT(*)::int AS pods
       FROM json_to_recordset($${params.length}::json) AS m(k text, a date, b date)
       JOIN days d ON d.day BETWEEN m.a AND m.b AND (d.next IS NULL OR d.next > m.b)
       GROUP BY 1, 2`,
      params,
    ),
  );
  return {
    months,
    windowDays: windowDays == null ? null : windowDays + 1,
    points: months.map((month) => {
      const counts: Record<PodKind, number> = { can: 0, powder: 0, extract: 0, flakes: 0 };
      for (const row of rows) if (str(row.k) === month.key) counts[str(row.kind) as PodKind] = num(row.pods);
      return { month: month.key, counts };
    }),
  };
}

/** Every order of a location counts in the state of its latest one, so locations and PODs add up without repeats. */
const LOC_STATE_CTES = `loc_state AS (
      SELECT DISTINCT ON (loc_id) loc_id, state FROM period_orders ORDER BY loc_id, ship_date DESC, order_id DESC
    )`;

function periodOrders(scope: ChartScope, params: unknown[]) {
  if (!scope.from) return "period_orders AS (SELECT * FROM scoped)";
  params.push(scope.from);
  return `period_orders AS (SELECT * FROM scoped WHERE ship_date >= $${params.length}::date)`;
}

export async function loadStates(sql: Sql, organizationId: string, scope: ChartScope): Promise<ChartData["states"]> {
  const params: unknown[] = [organizationId];
  const rows = asRows(
    await sql.query(
      `WITH ${scopedCte(scope, params, `, ${STATE_SQL} AS state`)}, ${periodOrders(scope, params)}, ${LOC_STATE_CTES},
       pl AS (${podLineSql({ orders: "period_orders", orgSlot: "$1", keep: ["loc_id"] })}),
       pods AS (SELECT loc_id, COUNT(DISTINCT flavor)::int AS can_pods FROM pl WHERE flavor IS NOT NULL AND pod_type = '${POD_TYPES.can}' GROUP BY 1),
       money AS (SELECT loc_id, SUM(order_revenue) AS revenue FROM period_orders GROUP BY 1)
       SELECT s.state, COUNT(*)::int AS locations, SUM(m.revenue) AS revenue, COALESCE(SUM(p.can_pods), 0)::int AS can_pods
       FROM loc_state s JOIN money m ON m.loc_id = s.loc_id LEFT JOIN pods p ON p.loc_id = s.loc_id
       GROUP BY 1 ORDER BY 3 DESC`,
      params,
    ),
  );
  return rows.map((row) => ({
    state: str(row.state),
    revenue: num(row.revenue),
    locations: num(row.locations),
    canPods: num(row.can_pods),
  }));
}

/** Revenue by the quarter of the account's first paid order. Needs the first day charted, so it returns a function. */
export async function loadCohorts(sql: Sql, organizationId: string, scope: ChartScope) {
  const params: unknown[] = [organizationId];
  const rows = asRows(
    await sql.query(
      `WITH ${accountRootsCte()}, ${scopedCte(scope, params)},
       -- One lookup per location, not per order.
       roots AS MATERIALIZED (
         SELECT a.id, ${accountRootSql("a")} AS root_id FROM accounts a WHERE a.id IN (SELECT loc_id FROM scoped)
       ),
       -- Each order carries its account's first quarter (a window, one pass), so revenue needs no join back to the
       -- accounts: that join compared about 17 million pairs on Direct.
       rooted AS (
         SELECT s.ship_date, s.order_revenue, r.root_id,
                to_char(MIN(s.ship_date) OVER (PARTITION BY r.root_id), 'YYYY"-Q"Q') AS quarter
         FROM scoped s JOIN roots r ON r.id = s.loc_id
       ),
       acct AS (
         SELECT root_id, MIN(quarter) AS quarter, MAX(ship_date) + ${POD_ACTIVE_DAYS} > $${params.length}::date AS active
         FROM rooted GROUP BY 1
       )
       SELECT quarter, NULL::text AS day, COUNT(*)::int AS accounts, COUNT(*) FILTER (WHERE active)::int AS active, 0 AS revenue FROM acct GROUP BY 1
       UNION ALL
       SELECT quarter, ship_date::text, 0, 0, SUM(order_revenue) FROM rooted GROUP BY 1, 2`,
      params,
    ),
  );
  return (from: string): ChartData["cohorts"] => {
    const buckets = cohortBuckets(from, scope.to, cohortGrain(from, scope.to));
    const byQuarter = new Map<string, ChartData["cohorts"]["rows"][number]>();
    for (const row of rows) {
      const quarter = str(row.quarter);
      let cohort = byQuarter.get(quarter);
      if (!cohort) byQuarter.set(quarter, (cohort = { quarter, accounts: 0, active: 0, revenue: buckets.map(() => 0) }));
      cohort.accounts += num(row.accounts);
      cohort.active += num(row.active);
      const day = dateOnly(row.day);
      if (!day || day < from) continue;
      const index = buckets.findLastIndex((bucket) => bucket.key <= day);
      if (index >= 0) cohort.revenue[index] += num(row.revenue);
    }
    return { buckets, rows: [...byQuarter.values()].sort((a, b) => a.quarter.localeCompare(b.quarter)) };
  };
}

export type ChartPick =
  | { chart: "flow"; step: FlowStep; from: string; to: string }
  | { chart: "state"; state: string };

/** The locations behind one bar or one state, with their orders, revenue and PODs in the selected period. */
export async function queryChartLocations(
  sql: Sql,
  organizationId: string,
  scope: ChartScope,
  pick: ChartPick,
): Promise<LocationRecord[]> {
  const params: unknown[] = [organizationId];
  const bind = (value: unknown) => `$${params.push(value)}`;
  const scoped = scopedCte(scope, params, `, ${STATE_SQL} AS state`);
  const period = periodOrders(scope, params);
  let picked: string;
  if (pick.chart === "state") {
    picked = `${LOC_STATE_CTES}, picked AS (SELECT loc_id FROM loc_state WHERE state = ${bind(pick.state)})`;
  } else {
    const a = `${bind(pick.from)}::date`;
    const b = `${bind(pick.to)}::date`;
    const where: Record<FlowStep, string> = {
      start: `gained < ${a} AND lost >= ${a}`,
      added: `n = 1 AND gained BETWEEN ${a} AND ${b}`,
      back: `n > 1 AND gained BETWEEN ${a} AND ${b}`,
      lost: `lost BETWEEN ${a} AND ${b}`,
      end: `gained <= ${b} AND lost > ${b}`,
    };
    // Postgres wants every parameter used, whichever step it is.
    picked = `${SPELL_CTES}, picked AS (SELECT DISTINCT loc_id FROM spells WHERE ${where[pick.step]} AND ${a} <= ${b})`;
  }
  const rows = asRows(
    await sql.query(
      `WITH ${scoped}, ${period}, ${picked},
       pl AS (${podLineSql({ orders: "period_orders", orgSlot: "$1", keep: ["loc_id"], where: "p.loc_id IN (SELECT loc_id FROM picked)" })}),
       pods AS (
         SELECT loc_id, COUNT(DISTINCT flavor) FILTER (WHERE ${POD_KIND_SQL} = 'can' AND flavor IS NOT NULL)::int AS can,
                COUNT(DISTINCT flavor) FILTER (WHERE ${POD_KIND_SQL} = 'powder' AND flavor IS NOT NULL)::int AS powder,
                COALESCE(MAX(1) FILTER (WHERE ${CREDITS_POD_SQL} AND ${POD_KIND_SQL} = 'extract'), 0) AS extract,
                COALESCE(MAX(1) FILTER (WHERE ${CREDITS_POD_SQL} AND ${POD_KIND_SQL} = 'flakes'), 0) AS flakes,
                BOOL_OR(unreported_cans) AS unreported
         FROM pl GROUP BY 1
       ),
       money AS (SELECT loc_id, COUNT(*)::int AS orders, SUM(order_revenue) AS revenue FROM period_orders GROUP BY 1),
       latest AS (SELECT DISTINCT ON (loc_id) loc_id, ship_date, state FROM scoped ORDER BY loc_id, ship_date DESC, order_id DESC)
       SELECT a.id::text AS id, a.name, l.state, a.external_id AS hubspot_id, l.ship_date::text AS last_order,
              COALESCE(m.orders, 0) AS orders, COALESCE(m.revenue, 0) AS revenue,
              COALESCE(p.can, 0) AS can, COALESCE(p.powder, 0) AS powder, COALESCE(p.extract, 0) AS extract,
              COALESCE(p.flakes, 0) AS flakes, COALESCE(p.unreported, false) AS unreported
       FROM picked k JOIN accounts a ON a.id = k.loc_id JOIN latest l ON l.loc_id = k.loc_id
       LEFT JOIN money m ON m.loc_id = k.loc_id LEFT JOIN pods p ON p.loc_id = k.loc_id
       ORDER BY 7 DESC, a.name`,
      params,
    ),
  );
  return rows.map((row) => ({
    kind: "location",
    id: str(row.id),
    name: str(row.name),
    status: null,
    state: str(row.state),
    lastOrderDate: str(row.last_order),
    orders: num(row.orders),
    revenue: num(row.revenue),
    skus: num(row.can),
    mixPods: num(row.powder),
    extractPods: num(row.extract),
    flakesPods: num(row.flakes),
    cansUnreported: row.unreported === true,
    hasOrdered: true,
    hubspotId: str(row.hubspot_id),
  }));
}
