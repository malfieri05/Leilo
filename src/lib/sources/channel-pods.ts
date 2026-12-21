import type { Sql } from "@/lib/db";
import { POD_TYPES } from "@/config/sku-pods";
import { podLineSql, podTotalSql } from "@/lib/directory/sku-pods";
import { dsdThroughPredicate, partnerFilterSql } from "@/lib/sources/dsd-model";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import { shipStateRegionSql, storeRegionSql } from "@/lib/sources/landed-state";
import type { LocationRecord } from "@/lib/metric-records-model";
import type { ChannelKey, RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * Can and drink-mix PODs on the Sales pages. A POD is one location carrying one flavor: a location with a paid line
 * item crediting that flavor in the period. Totals add PODs across locations (location × flavor). Can and drink-mix
 * PODs are always kept apart. What each line item credits comes from the SKU crosswalk sheet (see sku-pods.ts).
 */
export type PodScope = { region: RegionKey; from: string | null; to: string | null; channel: ChannelKey; partner: string | null };

export type ChannelPods = {
  /** Location × can flavor, and location × drink-mix flavor, in the period. */
  canPods: number;
  mixPods: number;
  /** Locations with at least one can POD, drink-mix POD, or can line with no flavor reported. */
  locations: number;
  canLocations: number;
  mixLocations: number;
  /** Active flavors on the crosswalk sheet (6 and 3). */
  canOf: number;
  mixOf: number;
  /** Locations carrying each flavor, in sheet order within each type. */
  byFlavor: { flavor: string; type: string; locations: number; revenue: number }[];
};

/** Retail orders on the page: Direct customers and stores buying through KEHE, DSD or UNFI. Never a distributor's own buy. */
export function podOrderWhere(scope: PodScope, params: unknown[]) {
  const direct = () =>
    `(o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(scope.region, params)})`;
  const dsd = (partner: string | null) =>
    `(${dsdThroughPredicate()} ${storeRegionSql(scope.region, params)} ${partnerFilterSql(partner, params)})`;
  const kehe = () => `(${channelThroughPredicate("KEHE")} ${storeRegionSql(scope.region, params)})`;
  const unfi = () => `(${channelThroughPredicate("UNFI")} ${storeRegionSql(scope.region, params)})`;
  if (scope.channel === "direct") return direct();
  if (scope.channel === "dsd") return dsd(scope.partner);
  if (scope.channel === "kehe") return kehe();
  if (scope.channel === "unfi") return unfi();
  return `(${direct()} OR ${dsd(null)} OR ${kehe()} OR ${unfi()})`;
}

function window(scope: PodScope, params: unknown[]) {
  if (!scope.from || !scope.to) return "TRUE";
  params.push(scope.from, scope.to);
  return `o.ship_date >= $${params.length - 1}::date AND o.ship_date <= $${params.length}::date`;
}

/** The scoped orders and their POD lines, as CTEs `scoped` and `pl`. `$1` is the organization. */
function podCtes(scope: PodScope, params: unknown[]) {
  const where = podOrderWhere(scope, params);
  const dates = window(scope, params);
  return `scoped AS (
      SELECT o.id AS order_id, o.account_id AS loc_id, o.ship_date, o.revenue AS order_revenue
      FROM orders o
      LEFT JOIN accounts a ON a.id = o.account_id
      WHERE o.organization_id = $1 AND o.account_id IS NOT NULL AND ${where} AND ${dates}
    ),
    pl AS (${podLineSql({ orders: "scoped", orgSlot: "$1", keep: ["loc_id", "ship_date"] })})`;
}

export async function loadChannelPods(sql: Sql, organizationId: string, scope: PodScope): Promise<ChannelPods> {
  const flavorParams: unknown[] = [organizationId];
  const totalParams: unknown[] = [organizationId];
  const [flavorRows, totalRows] = await Promise.all([
    sql.query(
      `WITH ${podCtes(scope, flavorParams)},
       sheet AS (
         SELECT s.pod_type, f.flavor, MIN(s.position * 100 + f.n) AS rank
         FROM sku_crosswalk_skus s
         CROSS JOIN LATERAL unnest(s.pod_flavors) WITH ORDINALITY AS f(flavor, n)
         WHERE s.organization_id = $1 AND s.pod_type IS NOT NULL
         GROUP BY 1, 2
       )
       SELECT pl.pod_type, pl.flavor, COUNT(DISTINCT pl.loc_id)::int AS locations, SUM(pl.revenue) AS revenue
       FROM pl LEFT JOIN sheet sh ON sh.flavor = pl.flavor AND sh.pod_type = pl.pod_type
       WHERE pl.flavor IS NOT NULL
       GROUP BY 1, 2
       ORDER BY pl.pod_type, MIN(sh.rank) NULLS LAST, pl.flavor`,
      flavorParams,
    ),
    sql.query(
      `WITH ${podCtes(scope, totalParams)}
       SELECT COUNT(DISTINCT loc_id) FILTER (WHERE flavor IS NOT NULL OR unreported_cans)::int AS locations,
              COUNT(DISTINCT loc_id) FILTER (WHERE pod_type = '${POD_TYPES.can}' AND flavor IS NOT NULL)::int AS can_locations,
              COUNT(DISTINCT loc_id) FILTER (WHERE pod_type = '${POD_TYPES.drinkMix}' AND flavor IS NOT NULL)::int AS mix_locations,
              ${podTotalSql("$1", POD_TYPES.can)} AS can_of,
              ${podTotalSql("$1", POD_TYPES.drinkMix)} AS mix_of
       FROM pl`,
      totalParams,
    ),
  ]);
  const byFlavor = (flavorRows as Record<string, unknown>[]).map((row) => ({
    flavor: String(row.flavor),
    type: String(row.pod_type),
    locations: Number(row.locations),
    revenue: Number(row.revenue),
  }));
  const totals = (totalRows as Record<string, unknown>[])[0] ?? {};
  const sum = (type: string) => byFlavor.filter((row) => row.type === type).reduce((total, row) => total + row.locations, 0);
  return {
    canPods: sum(POD_TYPES.can),
    mixPods: sum(POD_TYPES.drinkMix),
    locations: Number(totals.locations ?? 0),
    canLocations: Number(totals.can_locations ?? 0),
    mixLocations: Number(totals.mix_locations ?? 0),
    canOf: Number(totals.can_of ?? 0),
    mixOf: Number(totals.mix_of ?? 0),
    byFlavor,
  };
}

/** One row per location with a POD (or a can with no flavor reported) in the period, with its two POD counts. */
export async function loadChannelPodLocations(sql: Sql, organizationId: string, scope: PodScope): Promise<LocationRecord[]> {
  const params: unknown[] = [organizationId];
  const rows = (await sql.query(
    `WITH ${podCtes(scope, params)},
     pods AS (
       SELECT loc_id,
              COUNT(DISTINCT flavor) FILTER (WHERE pod_type = '${POD_TYPES.can}')::int AS can_pods,
              COUNT(DISTINCT flavor) FILTER (WHERE pod_type = '${POD_TYPES.drinkMix}')::int AS mix_pods,
              BOOL_OR(unreported_cans) AS unreported
       FROM pl GROUP BY 1
       HAVING COUNT(flavor) > 0 OR BOOL_OR(unreported_cans)
     ),
     money AS (
       SELECT loc_id, COUNT(DISTINCT order_id)::int AS orders, SUM(order_revenue) AS revenue, MAX(ship_date) AS last_order
       FROM (SELECT DISTINCT order_id, loc_id, order_revenue, ship_date FROM scoped) s GROUP BY 1
     )
     SELECT a.id::text AS id, a.name, COALESCE(NULLIF(a.state_code, ''), '') AS state, a.external_id AS hubspot_id,
            m.orders, m.revenue, m.last_order::text AS last_order, p.can_pods, p.mix_pods, p.unreported
     FROM pods p
     JOIN accounts a ON a.id = p.loc_id
     JOIN money m ON m.loc_id = p.loc_id
     ORDER BY m.revenue DESC NULLS LAST, a.name`,
    params,
  )) as Record<string, unknown>[];
  return rows.map((row) => ({
    kind: "location",
    id: String(row.id),
    name: String(row.name ?? ""),
    status: null,
    state: String(row.state ?? ""),
    lastOrderDate: String(row.last_order ?? "").slice(0, 10),
    orders: Number(row.orders ?? 0),
    revenue: Number(row.revenue ?? 0),
    skus: Number(row.can_pods ?? 0),
    mixPods: Number(row.mix_pods ?? 0),
    cansUnreported: row.unreported === true,
    hasOrdered: true,
    hubspotId: String(row.hubspot_id ?? ""),
  }));
}

/**
 * CTEs `<name>_orders` and `<name>` giving can_pods, mix_pods and unreported (cans with no flavor reported) per `key`,
 * for leader and tier tables. `from` joins orders `o` to accounts `a`; `where` filters them; `$1` is the organization.
 */
export function podCountCteSql(input: { name: string; key: string; from: string; where: string }) {
  return `${input.name}_orders AS (
         SELECT o.id AS order_id, ${input.key} AS pod_key
         FROM ${input.from}
         WHERE ${input.where}
       ),
       ${input.name} AS (
         SELECT pod_key,
                COUNT(DISTINCT flavor) FILTER (WHERE pod_type = '${POD_TYPES.can}')::int AS can_pods,
                COUNT(DISTINCT flavor) FILTER (WHERE pod_type = '${POD_TYPES.drinkMix}')::int AS mix_pods,
                COALESCE(BOOL_OR(unreported_cans), false) AS unreported
         FROM (${podLineSql({ orders: `${input.name}_orders`, orgSlot: "$1", keep: ["pod_key"] })}) x
         GROUP BY 1
       )`;
}

/** Select columns for {@link podCountCteSql} joined as `alias`. */
export function podCountColumnsSql(alias: string, suffix = "") {
  return `COALESCE(MAX(${alias}.can_pods), 0)::int AS can_pods${suffix},
         COALESCE(MAX(${alias}.mix_pods), 0)::int AS mix_pods${suffix},
         COALESCE(BOOL_OR(${alias}.unreported), false) AS cans_unreported${suffix}`;
}
