import { dataGeneration } from "@/lib/data-generation";
import { cacheLife, cacheTag } from "next/cache";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { asRows, dateOnly, num, str } from "@/lib/directory/db-access";
import { podLineSql } from "@/lib/directory/sku-pods";
import { packJson, unpackJson } from "@/lib/packed-json";
import { CREDITS_POD_SQL, POD_KIND_SQL, podSpellCtes, type PodKind } from "@/lib/pods/events";
import { daysIn, velocityMonths, type VelocityData } from "@/lib/pods/velocity-model";
import { TOO_EARLY_DAYS, runRateWindow } from "@/lib/run-rate";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { podOrderWhere } from "@/lib/sources/channel-pods";
import { hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import type { ChannelKey, RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export type VelocityResult =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "ready"; data: VelocityData };

/** "channel" keeps Direct, DSD, KEHE and UNFI apart plus "all". "distributor" keeps each distributor key apart. */
export type VelocityGrouping = "channel" | "distributor";

export type VelocityScope = {
  region: RegionKey;
  channel: ChannelKey;
  /** DSD partner slug, on the DSD page. */
  partner: string | null;
  from: string | null;
  to: string | null;
  today: string;
  grouping: VelocityGrouping;
};

export function velocityScope(input: {
  region: RegionKey;
  channel: ChannelKey;
  partner?: string | null;
  period: Pick<ResolvedPeriod, "from" | "to">;
  today: string;
  grouping?: VelocityGrouping;
}): VelocityScope {
  const { from, to } = input.period;
  return {
    region: input.region,
    channel: input.channel,
    partner: input.partner ?? null,
    from,
    // A period that runs past today stops at today, or the empty days ahead would lower every number.
    to: to && to < input.today ? to : input.today,
    today: input.today,
    grouping: input.grouping ?? "channel",
  };
}

/** Velocity for a Sales page, or for every distributor. Kept in the shared cache with the sales pages. */
export async function loadVelocity(scope: VelocityScope): Promise<VelocityResult> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return { state: "ready", data: unpackJson(await cachedVelocity(scope)) };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedVelocity(scope: VelocityScope) {
  return dataGeneration().then((generation) => cachedVelocityFor(generation, scope));
}

async function cachedVelocityFor(generation: number, scope: VelocityScope) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  return packJson(await queryVelocity(sql, await leiloOrganizationId(sql), scope));
}

const METHOD_SQL = `CASE WHEN o.direction = 'direct' THEN lower(${hubspotSalesToChannelSql()}) ELSE lower(o.ordering_method) END`;
const DISTRIBUTOR_SQL = `CASE WHEN o.direction = 'through' AND o.ordering_method = 'DSD'
    THEN 'dsd:' || COALESCE(NULLIF(btrim(o.dsd_partner_key), ''), NULLIF(btrim(o.partner), ''), '')
    ELSE ${METHOD_SQL} END`;

export async function queryVelocity(sql: Sql, organizationId: string, scope: VelocityScope): Promise<VelocityData> {
  const params: unknown[] = [organizationId];
  const bind = (value: unknown) => `$${params.push(value)}`;
  const where = podOrderWhere({ ...scope, from: null, to: null }, params);
  const to = scope.to ?? scope.today;
  const toSlot = bind(to);
  const fromSlot = bind(scope.from);
  const months = velocityMonths(to);
  const window = runRateWindow(to);
  const winFrom = bind(window.from);
  const winTo = bind(window.to);
  const firstMonthSlot = bind(months[0].from);
  const monthSlot = bind(JSON.stringify(months.map(({ key, from, to: end }) => ({ key, a: from, b: end }))));
  const single = scope.grouping === "channel" && scope.channel !== "all";
  const group = scope.grouping === "distributor" ? DISTRIBUTOR_SQL : METHOD_SQL;
  const rows = asRows(
    await sql.query(
      `WITH scoped AS (
         SELECT o.id AS order_id, o.account_id AS loc_id, o.ship_date, ${group} AS grp
         FROM orders o LEFT JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1 AND o.account_id IS NOT NULL AND ${where} AND o.ship_date <= ${toSlot}::date
       ),
       pl0 AS (${podLineSql({ orders: "scoped", orgSlot: "$1", keep: ["loc_id", "ship_date", "grp"], units: true })}),
       pl AS MATERIALIZED (
         SELECT p.*, g.g FROM pl0 p
         CROSS JOIN LATERAL unnest(${single ? "ARRAY['all']" : scope.grouping === "distributor" ? "ARRAY[p.grp]" : "ARRAY['all', p.grp]"}) AS g(g)
       ),
       ${podSpellCtes("pl", "g")},
       span AS (
         SELECT 'period' AS k, COALESCE(${fromSlot}::date, (SELECT MIN(day) FROM pod_days), ${toSlot}::date) AS a, ${toSlot}::date AS b
         UNION ALL
         SELECT m.key, m.a, m.b FROM json_to_recordset(${monthSlot}::json) AS m(key text, a date, b date)
       ),
       -- Monthly trend: each month's sales ÷ its active POD-days (a POD is active 180 days after its last order).
       active AS (
         SELECT s.k, p.g, p.kind, p.item, SUM(LEAST(p.lost, s.b + 1) - GREATEST(p.gained, s.a))::int AS pod_days
         FROM pod_spells p JOIN span s ON p.gained <= s.b AND p.lost > s.a
         WHERE s.k <> 'period' AND p.g = 'all'
         GROUP BY 1, 2, 3, 4
       ),
       -- The trend months are whole calendar months, the last one cut at the end date (every pl row is on or before it), so
       -- a line's month key is its ship month: one pass instead of one pass per month.
       sold AS (
         SELECT to_char(p.ship_date, 'YYYY-MM') AS k, p.g, ${POD_KIND_SQL} AS kind, COALESCE(p.flavor, '') AS item,
                SUM(p.revenue) AS revenue, SUM(p.units) AS units,
                COALESCE(SUM(p.revenue) FILTER (WHERE p.units <= 0), 0) AS no_units
         FROM pl p
         WHERE ${CREDITS_POD_SQL} AND p.g = 'all' AND p.ship_date >= ${firstMonthSlot}::date
         GROUP BY 1, 2, 3, 4
       ),
       -- Per POD (location × flavor or product, per group): its clock starts at the location's first order of it.
       -- 12+ months old: sales in the last 12 full months ÷ the window's weeks. Newer: sales since the first order ÷
       -- weeks since it (at least 1, at most the window; when capped, only the sales of the window's length before the
       -- end count, so sales and weeks cover the same days). Under 60 days: counted apart, never in the velocity.
       pod_lines AS (
         SELECT x.*, MIN(x.ship_date) OVER (PARTITION BY x.g, x.loc_id, x.kind, x.item) AS first
         FROM (
           SELECT g, loc_id, ship_date, ${POD_KIND_SQL} AS kind, COALESCE(flavor, '') AS item, revenue, units
           FROM pl WHERE ${CREDITS_POD_SQL}
         ) x
       ),
       pod_rate AS (
         SELECT g, kind, item, loc_id,
                (${toSlot}::date - first) < ${TOO_EARLY_DAYS} AS early,
                CASE WHEN first <= ${winFrom}::date THEN ${winTo}::date - ${winFrom}::date + 1
                     ELSE LEAST(GREATEST(7, ${toSlot}::date - first), ${winTo}::date - ${winFrom}::date + 1) END AS days,
                COALESCE(SUM(revenue) FILTER (WHERE counts), 0) AS revenue,
                COALESCE(SUM(units) FILTER (WHERE counts), 0) AS units,
                COALESCE(SUM(revenue) FILTER (WHERE counts AND units <= 0), 0) AS no_units
         FROM (
           SELECT l.*, CASE WHEN l.first <= ${winFrom}::date THEN l.ship_date BETWEEN ${winFrom}::date AND ${winTo}::date
                            ELSE l.ship_date BETWEEN GREATEST(l.first, ${toSlot}::date - (${winTo}::date - ${winFrom}::date)) AND ${toSlot}::date END AS counts
           FROM pod_lines l
         ) y
         GROUP BY g, kind, item, loc_id, first
       ),
       pod_cells AS (
         SELECT g, kind, item,
                COALESCE(SUM(days) FILTER (WHERE NOT early AND revenue > 0), 0)::int AS pod_days,
                COALESCE(SUM(revenue) FILTER (WHERE NOT early AND revenue > 0), 0) AS revenue,
                COALESCE(SUM(units) FILTER (WHERE NOT early AND revenue > 0), 0) AS units,
                COALESCE(SUM(no_units) FILTER (WHERE NOT early AND revenue > 0), 0) AS no_units,
                (COUNT(*) FILTER (WHERE NOT early AND revenue > 0))::int AS pods,
                (COUNT(*) FILTER (WHERE early))::int AS too_early
         FROM pod_rate GROUP BY 1, 2, 3
       )
       SELECT 'period' AS k, g, kind, item, pod_days, revenue, units, no_units, pods, too_early, NULL::date AS start
       FROM pod_cells
       UNION ALL
       SELECT COALESCE(a.k, d.k), COALESCE(a.g, d.g), COALESCE(a.kind, d.kind), COALESCE(a.item, d.item),
              COALESCE(a.pod_days, 0), COALESCE(d.revenue, 0), COALESCE(d.units, 0), COALESCE(d.no_units, 0), 0, 0, NULL
       FROM active a FULL JOIN sold d ON d.k = a.k AND d.g = a.g AND d.kind = a.kind AND d.item = a.item
       UNION ALL
       SELECT 'unflavored', p.g, NULL, NULL, 0, SUM(p.revenue), 0, 0, 0, 0, NULL
       FROM pl p JOIN span s ON s.k = 'period' AND p.ship_date BETWEEN s.a AND s.b
       WHERE p.unreported_cans GROUP BY p.g
       UNION ALL
       SELECT 'start', NULL, NULL, NULL, 0, 0, 0, 0, 0, 0, a FROM span WHERE k = 'period'`,
      params,
    ),
  );
  const start = rows.find((row) => str(row.k) === "start");
  const from = dateOnly(start?.start) ?? scope.from ?? to;
  const cell = (row: Record<string, unknown>) => ({
    revenue: num(row.revenue),
    units: num(row.units),
    noUnits: num(row.no_units),
    podDays: num(row.pod_days),
    pods: num(row.pods),
    tooEarly: num(row.too_early),
  });
  const trend = new Map<string, VelocityData["trend"][number]>();
  const out: VelocityData = { from, to, days: daysIn(from, to), window, rows: [], months, trend: [], unflavored: [] };
  for (const row of rows) {
    const key = str(row.k);
    const kind = str(row.kind) as PodKind;
    if (key === "start") continue;
    if (key === "unflavored") out.unflavored.push({ group: str(row.g), revenue: num(row.revenue) });
    else if (key === "period") out.rows.push({ group: str(row.g), kind, item: str(row.item), ...cell(row) });
    else {
      const id = `${key}|${kind}`;
      const add = cell(row);
      const sum = trend.get(id);
      if (sum) {
        sum.revenue += add.revenue;
        sum.units += add.units;
        sum.noUnits += add.noUnits;
        sum.podDays += add.podDays;
        sum.pods += add.pods;
        sum.tooEarly += add.tooEarly;
      } else trend.set(id, { month: key, kind, ...add });
    }
  }
  out.rows.sort((a, b) => a.group.localeCompare(b.group) || a.kind.localeCompare(b.kind) || a.item.localeCompare(b.item));
  // Month, then kind: a fixed order (the page looks rows up by both, so the order never shows).
  out.trend = [...trend.values()].sort((a, b) => a.month.localeCompare(b.month) || a.kind.localeCompare(b.kind));
  return out;
}
