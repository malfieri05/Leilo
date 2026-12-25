// Circular with directory/sql.ts, safe: only called inside functions.
import { storedStatusKeySql } from "@/lib/directory/sql";
import { runRateSql, tooEarlySql } from "@/lib/run-rate";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { overviewLandedSql } from "@/lib/sources/landed-state";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * Run rates in SQL, for every list that sorts or pages in the database. The math is `runRateSql` in run-rate.ts, the
 * same as `locationRunRate`; pages show the TypeScript result read back from the `rr_*` columns.
 *
 * `runRateCtes` expects two CTEs before it:
 * - `paid` (loc_id, root_id, ship_date, revenue): the page's retailer-paid order rows, one per order.
 * - `tree` (id, root_id): every HubSpot company with its chain root.
 * and `selfPaid`, a SELECT of (loc_id, root_id, ship_date, revenue) for every paid order of the self-distribution chains,
 * without the page's narrowing filters, so a chain's run rate is the whole chain's even on one store's page.
 *
 * It adds:
 * - `rr_loc` (loc_id, root_id, rr_first, rr_window, rr_to_date, rr_share, rr_self, rr_monthly, rr_too_early): the
 *   location's run rate. A store of a self-distribution chain has the chain's inputs and `rr_share` = the chain's active
 *   locations, so its rate is the chain's ÷ that count.
 * - `rr_root` (root_id, rr_monthly, rr_too_early, rr_counted, rr_too_early_count, rr_self, rr_first, rr_window,
 *   rr_to_date): a parent's run rate. A self-distribution chain shows the chain's own run rate; any other parent shows
 *   the average of its locations (too-early and zero ones left out), or, when none count, the average of its too-early
 *   locations, marked too early.
 */
export function runRateCtes(slots: { asOf: string; from: string; to: string }, selfPaid: string) {
  const range = (alias: string) => `MIN(${alias}.ship_date) FILTER (WHERE ${alias}.ship_date <= ${slots.asOf}::date) AS rr_first,
           COALESCE(SUM(${alias}.revenue) FILTER (WHERE ${alias}.ship_date >= ${slots.from}::date AND ${alias}.ship_date <= ${slots.to}::date), 0) AS rr_window,
           COALESCE(SUM(${alias}.revenue) FILTER (WHERE ${alias}.ship_date <= ${slots.asOf}::date), 0) AS rr_to_date`;
  const rate = (alias: string) =>
    runRateSql({ first: `${alias}.rr_first`, window: `${alias}.rr_window`, toDate: `${alias}.rr_to_date` }, slots);
  const early = (alias: string) => tooEarlySql(`${alias}.rr_first`, slots.asOf);
  return `rr_loc_in AS (
    SELECT p.loc_id, p.root_id, ${range("p")}
    FROM paid p
    GROUP BY p.loc_id, p.root_id
  ),
  rr_self AS (
    SELECT DISTINCT t.root_id
    FROM tree t
    JOIN accounts m ON m.id = t.id
    WHERE m.self_distribution
  ),
  rr_self_in AS (
    SELECT q.root_id, ${range("q")}, bool_or(q.loc_id = q.root_id) AS rr_root_orders
    FROM (${selfPaid}) q
    GROUP BY q.root_id
  ),
  -- A chain's active locations: the stores under the parent whose HubSpot Type (their own, else their parent's, else
  -- the chain root's) is Key, Mature, New or At Risk Customer, as on the Retailer Map, distributors left out; plus the
  -- parent when it orders itself. Both from the whole chain, not the page's filters, so a store's page and the lists
  -- divide by the same count. Not limited to the region: a chain's stores are counted wherever they are.
  rr_self_n AS (
    SELECT s.root_id,
           (SELECT COUNT(*)
              FROM tree t
              JOIN accounts m ON m.id = t.id
              LEFT JOIN accounts p ON p.id = m.parent_account_id
              JOIN accounts r ON r.id = t.root_id
             WHERE t.root_id = s.root_id AND t.id <> t.root_id
               AND ${storedStatusKeySql("COALESCE(NULLIF(btrim(m.customer_type), ''), NULLIF(btrim(p.customer_type), ''), NULLIF(btrim(r.customer_type), ''))")} IN ('key', 'mature', 'new', 'at-risk')
               ${excludeDistributorAccountSql("m")})
             + CASE WHEN COALESCE(c.rr_root_orders, FALSE) THEN 1 ELSE 0 END AS active
    FROM rr_self s
    LEFT JOIN rr_self_in c ON c.root_id = s.root_id
  ),
  rr_loc AS (
    SELECT z.*, ${rate("z")} / z.rr_share AS rr_monthly, ${early("z")} AS rr_too_early
    FROM (
      SELECT l.loc_id, l.root_id,
             COALESCE(c.rr_first, l.rr_first) AS rr_first,
             CASE WHEN c.root_id IS NULL THEN l.rr_window ELSE c.rr_window END AS rr_window,
             CASE WHEN c.root_id IS NULL THEN l.rr_to_date ELSE c.rr_to_date END AS rr_to_date,
             CASE WHEN c.root_id IS NULL THEN 1 ELSE GREATEST(n.active, 1) END AS rr_share,
             c.root_id IS NOT NULL AS rr_self
      FROM rr_loc_in l
      LEFT JOIN rr_self_in c ON c.root_id = l.root_id
      LEFT JOIN rr_self_n n ON n.root_id = l.root_id
    ) z
  ),
  rr_root AS (
    SELECT g.root_id,
           CASE WHEN c.root_id IS NOT NULL THEN ${rate("c")} ELSE COALESCE(g.avg_counted, g.avg_early) END AS rr_monthly,
           CASE WHEN c.root_id IS NOT NULL THEN ${early("c")} ELSE (g.counted = 0 AND g.early > 0) END AS rr_too_early,
           g.counted AS rr_counted,
           g.early AS rr_too_early_count,
           c.root_id IS NOT NULL AS rr_self,
           c.rr_first, c.rr_window, c.rr_to_date
    FROM (
      SELECT x.root_id,
             AVG(x.rr_monthly) FILTER (WHERE NOT x.rr_too_early AND x.rr_monthly > 0) AS avg_counted,
             AVG(x.rr_monthly) FILTER (WHERE x.rr_too_early) AS avg_early,
             (COUNT(*) FILTER (WHERE NOT x.rr_too_early AND x.rr_monthly > 0))::int AS counted,
             (COUNT(*) FILTER (WHERE x.rr_too_early))::int AS early
      FROM rr_loc x
      GROUP BY x.root_id
    ) g
    LEFT JOIN rr_self_in c ON c.root_id = g.root_id
  )`;
}

/**
 * `selfPaid` for `runRateCtes`: every retailer-paid order of a company under a self-distribution chain, with the same
 * region rule and distributor exclusion as the directory. Reads `tree` and `rr_self`.
 */
export function selfPaidSql(region: RegionKey, params: unknown[]) {
  return `SELECT a.id AS loc_id, t.root_id, o.ship_date, o.revenue
      FROM orders o
      JOIN accounts a ON a.id = o.account_id
      JOIN tree t ON t.id = a.id AND t.root_id IN (SELECT root_id FROM rr_self)
      WHERE o.organization_id = $1
        AND a.organization_id = $1
        AND o.ship_date IS NOT NULL
        AND a.source = 'hubspot'
        AND ${hubspotRetailerPaidSql("o")}
        ${overviewLandedSql(region, params)}
        ${excludeDistributorAccountSql("a")}`;
}
