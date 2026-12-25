import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { trackedTypeCase } from "@/lib/sources/channel-trends";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { overviewLandedSql, storeRegionSql } from "@/lib/sources/landed-state";
import { addDays } from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { POD_TYPES } from "@/config/sku-pods";
import { podCountsSql, podLineSql, podTotalSql } from "@/lib/directory/sku-pods";
import { runRateWindow } from "@/lib/run-rate";
import { runRateCtes, selfPaidSql } from "@/lib/run-rate-sql";
import type { DirectoryScope } from "@/lib/directory/types";

/**
 * Shared SQL for the Accounts / Locations / Distributors directories.
 *
 * Order scope is exactly the dashboard Location snapshot scope (`healthTotals` in sales-overview.ts): the
 * retailer-paid orders (`hubspotRetailerPaidSql`: HubSpot Direct plus sales through KEHE, UNFI, and DSD), the same
 * region rule (`overviewLandedSql`), and the same distributor-name exclusion (`excludeDistributorAccountSql`).
 * Invoices to distributors are not retailer revenue.
 *
 * LOCATION = `orders.account_id` (the HubSpot company on the order).
 * ACCOUNT  = the `tree` root of the location, the top of the HubSpot parent chain. Orders are only ever read at the
 * location row and rolled up by root id, so revenue is never counted at both levels.
 */

/** Same channel split as the Account Details panel on Sales Overview. */
export const RETAILER_CHANNEL_SQL = `CASE
  WHEN o.ordering_method = 'Direct' AND o.direction = 'direct' AND o.exclude_from_direct = false THEN 'Direct'
  WHEN o.ordering_method = 'KEHE' AND o.direction = 'through' THEN 'KEHE'
  WHEN o.ordering_method = 'UNFI' AND o.direction = 'through' THEN 'UNFI'
  ELSE 'DSD'
END`;

/** HubSpot company Type value to a directory status key. `CUSTOMER` is Mature, as in HubSpot. */
export function storedStatusKeySql(typeExpr: string) {
  return `CASE lower(btrim(COALESCE(${typeExpr}, '')))
    WHEN 'key customer' THEN 'key'
    WHEN 'mature customer' THEN 'mature'
    WHEN 'customer' THEN 'mature'
    WHEN 'new customer' THEN 'new'
    WHEN 'at risk customer' THEN 'at-risk'
    WHEN 'past customer' THEN 'past'
  END`;
}

function statusKeyFromTrackedSql(expr: string) {
  return `CASE ${expr}
    WHEN 'Key Customer' THEN 'key'
    WHEN 'Mature Customer' THEN 'mature'
    WHEN 'New Customer' THEN 'new'
    WHEN 'At Risk Customer' THEN 'at-risk'
  END`;
}

export function industrySql(h: string, a: string) {
  return `NULLIF(btrim(COALESCE(NULLIF(btrim(${h}.industry_type), ''), NULLIF(btrim(${a}.industry_type), ''), '')), '')`;
}

export function hubspotTypeSql(h: string, a: string) {
  return `NULLIF(btrim(COALESCE(NULLIF(btrim(${h}.customer_type), ''), NULLIF(btrim(${a}.customer_type), ''), '')), '')`;
}

export type CteOptions = {
  organizationId: string;
  scope: DirectoryScope;
  /** Limit to one account (chain root). */
  rootId?: string | null;
  /** Limit to one location. */
  locationId?: string | null;
  /** Search: limit to accounts whose name has this lower-case text, and locations whose name, account or address does. */
  matching?: string | null;
  /** Limit to these accounts (with all their locations) plus these locations. */
  only?: { rootIds: string[]; locationIds: string[] } | null;
  /** Keep every date in `pod_line` for every location (POD gaps). Lists keep only the last 12 months. */
  allPodDates?: boolean;
};

/** Search text of a company name, with the label the lists show for a blank one. */
export function hasTextSql(name: string, slot: string, blankLabel: string) {
  return `strpos(lower(COALESCE(NULLIF(${name}, ''), '${blankLabel}')), ${slot}) > 0`;
}

function matchingSql(slot: string) {
  return `AND (
      ${hasTextSql("a.name", slot, "Unnamed location")}
      OR strpos(lower(COALESCE(a.address, '')), ${slot}) > 0
      OR t.root_id IN (SELECT m.id FROM accounts m WHERE m.organization_id = $1 AND ${hasTextSql("m.name", slot, "Unnamed account")})
    )`;
}

export type Ctes = {
  /** Starts with `WITH`; the caller appends more CTEs or a SELECT. */
  text: string;
  params: unknown[];
  bind: (value: unknown) => string;
  asOfSlot: string;
};

export function buildCtes(options: CteOptions): Ctes {
  const { scope } = options;
  const params: unknown[] = [options.organizationId];
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const region = overviewLandedSql(scope.region, params);
  const childRegion = storeRegionSql(scope.region, params, "c");
  const asOfSlot = bind(scope.asOf);
  const t12 = bind(addDays(scope.asOf, -365));
  const d90 = bind(addDays(scope.asOf, -90));
  const cur = windowSql("p.ship_date", scope.from, scope.to, bind);
  const prior = scope.compareFrom && scope.compareTo ? windowSql("p.ship_date", scope.compareFrom, scope.compareTo, bind) : "FALSE";
  const scopeFilter = [
    options.rootId ? `AND t.root_id = ${bind(options.rootId)}::uuid` : "",
    options.locationId ? `AND a.id = ${bind(options.locationId)}::uuid` : "",
    options.matching ? matchingSql(bind(options.matching)) : "",
    options.only
      ? `AND (t.root_id = ANY(${bind(options.only.rootIds)}::uuid[]) OR a.id = ANY(${bind(options.only.locationIds)}::uuid[]))`
      : "",
  ].join("\n    ");
  const status = (orders: string, last: string) => trackedTypeCase(orders, last, asOfSlot);
  // Run rate (average monthly revenue): src/lib/run-rate.ts. The window is the 12 full months before the as-of month.
  const rrWindow = runRateWindow(scope.asOf);
  const rrSlots = { asOf: asOfSlot, from: bind(rrWindow.from), to: bind(rrWindow.to) };
  const rrSelf = selfPaidSql(scope.region, params);

  const text = `WITH ${accountRootsCte()},
  ${hubspotIndustryCte()},
  tree AS (
    SELECT a.id, ${accountRootSql("a")} AS root_id
    FROM accounts a
    WHERE a.organization_id = $1 AND a.source = 'hubspot'
  ),
  paid AS (
    SELECT o.id AS order_id, a.id AS loc_id, t.root_id, o.ship_date, o.revenue,
           ${RETAILER_CHANNEL_SQL} AS channel,
           -- The configured DSD partner (src/config/dsd-partners.ts) wins. Orders with none keep the legacy slug,
           -- which never matches a distributor company.
           COALESCE(NULLIF(btrim(o.dsd_partner_key), ''), NULLIF(btrim(o.partner), ''), '') AS partner,
           NULLIF(a.state_code, '') AS state_code
    FROM orders o
    JOIN accounts a ON a.id = o.account_id
    JOIN tree t ON t.id = a.id
    WHERE o.organization_id = $1
      AND a.organization_id = $1
      AND o.ship_date IS NOT NULL
      AND ${hubspotRetailerPaidSql("o")}
      ${region}
      ${excludeDistributorAccountSql("a")}
      ${scopeFilter}
  ),
  ${runRateCtes(rrSlots, rrSelf)},
  loc AS (
    SELECT p.loc_id, p.root_id,
           COUNT(*) FILTER (WHERE p.ship_date <= ${asOfSlot}::date)::int AS orders_to_date,
           MAX(p.ship_date) FILTER (WHERE p.ship_date <= ${asOfSlot}::date) AS last_order,
           MIN(p.ship_date) AS first_order,
           COALESCE(SUM(p.revenue), 0) AS lifetime_revenue,
           COALESCE(SUM(p.revenue) FILTER (WHERE ${cur}), 0) AS period_revenue,
           COALESCE(SUM(p.revenue) FILTER (WHERE ${prior}), 0) AS prior_revenue,
           COUNT(*) FILTER (WHERE ${cur})::int AS period_orders
    FROM paid p
    GROUP BY p.loc_id, p.root_id
  ),
  keyed AS (
    SELECT DISTINCT p.loc_id, p.root_id, k.key, (p.ship_date >= ${t12}::date) AS recent
    FROM paid p
    CROSS JOIN LATERAL unnest(
      CASE WHEN p.channel = 'DSD'
        THEN CASE WHEN p.partner <> '' THEN ARRAY['dsd', 'dsd:' || p.partner] ELSE ARRAY['dsd'] END
        ELSE ARRAY[lower(p.channel)]
      END
    ) AS k(key)
  ),
  loc_keys AS (
    SELECT loc_id,
           ARRAY_AGG(DISTINCT key) FILTER (WHERE recent) AS recent_keys,
           ARRAY_AGG(DISTINCT key) AS all_keys
    FROM keyed GROUP BY loc_id
  ),
  root_keys AS (
    SELECT root_id,
           ARRAY_AGG(DISTINCT key) FILTER (WHERE recent) AS recent_keys,
           ARRAY_AGG(DISTINCT key) AS all_keys
    FROM keyed GROUP BY root_id
  ),
  -- Paid line items mapped through the SKU crosswalk (src/lib/directory/sku-pods.ts). Pages scoped to one account
  -- or location keep every date for "last ordered"; the rest only need the last 12 months.
  pod_line AS (
    ${podLineSql({
      orders: "paid",
      orgSlot: "$1",
      keep: ["order_id", "loc_id", "root_id", "ship_date", "channel", "partner"],
      where: options.rootId || options.locationId || options.allPodDates ? undefined : `p.ship_date > ${t12}::date`,
    })}
  ),
  -- Can, Kava powder, Kava extract and Kava flakes PODs (counted apart) in the last 90 days, plus the formats and other product types bought then.
  sku_loc AS (
    SELECT loc_id, ${podCountsSql()}
    FROM pod_line
    WHERE ship_date > ${d90}::date AND ship_date <= ${asOfSlot}::date
    GROUP BY loc_id
  ),
  sku_root AS (
    SELECT root_id, ${podCountsSql()}
    FROM pod_line
    WHERE ship_date > ${d90}::date AND ship_date <= ${asOfSlot}::date
    GROUP BY root_id
  ),
  kids AS (
    SELECT t.root_id, COUNT(*)::int AS child_locations
    FROM tree t
    JOIN accounts c ON c.id = t.id
    WHERE t.id <> t.root_id
      ${childRegion}
    GROUP BY t.root_id
  ),
  loc_rows AS (
    SELECT a.id, a.name, a.address, NULLIF(a.state_code, '') AS state, a.external_id AS hubspot_id,
           NULLIF(btrim(a.owner_name), '') AS owner,
           ${industrySql("h", "a")} AS industry,
           ${hubspotTypeSql("h", "a")} AS hubspot_type,
           l.root_id AS account_id, r.name AS account_name,
           (l.root_id <> l.loc_id OR COALESCE(k.child_locations, 0) > 0) AS has_parent_account,
           (a.parent_account_id IS NULL AND COALESCE(k.child_locations, 0) = 0 AND NULLIF(btrim(a.chain_name), '') IS NOT NULL) AS no_parent_record,
           l.last_order, l.first_order, l.orders_to_date, l.period_orders,
           l.period_revenue, l.prior_revenue, l.lifetime_revenue,
           COALESCE(sl.can_pods, 0) AS skus,
           COALESCE(sl.mix_pods, 0) AS mix_pods,
           COALESCE(sl.extract_pods, 0) AS extract_pods,
           COALESCE(sl.flakes_pods, 0) AS flakes_pods,
           COALESCE(sl.unreported, false) AS cans_unreported,
           ${podTotalSql("$1", POD_TYPES.can)} AS can_pods_of,
           ${podTotalSql("$1", POD_TYPES.drinkMix)} AS mix_pods_of,
           COALESCE(sl.formats, ARRAY[]::text[]) AS sku_formats,
           COALESCE(sl.others, ARRAY[]::text[]) AS other_products,
           COALESCE(lk.recent_keys, lk.all_keys, ARRAY[]::text[]) AS keys,
           ${asOfSlot}::text AS rr_as_of, rr.rr_first, rr.rr_window, rr.rr_to_date, rr.rr_share, rr.rr_self, rr.rr_monthly, rr.rr_too_early,
           COALESCE(
             ${statusKeyFromTrackedSql(status("l.orders_to_date", "l.last_order"))},
             CASE WHEN ${storedStatusKeySql(hubspotTypeSql("h", "a"))} = 'past' THEN 'past' END
           ) AS status
    FROM loc l
    JOIN accounts a ON a.id = l.loc_id
    JOIN accounts r ON r.id = l.root_id
    LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
    LEFT JOIN loc_keys lk ON lk.loc_id = l.loc_id
    LEFT JOIN sku_loc sl ON sl.loc_id = l.loc_id
    LEFT JOIN kids k ON k.root_id = l.root_id
    LEFT JOIN rr_loc rr ON rr.loc_id = l.loc_id
  ),
  root_status AS (
    SELECT x.account_id AS root_id,
           MIN(CASE x.status WHEN 'key' THEN 1 WHEN 'mature' THEN 2 WHEN 'new' THEN 3 WHEN 'at-risk' THEN 4 WHEN 'past' THEN 5 END) AS best_rank
    FROM loc_rows x
    WHERE x.status IS NOT NULL
    GROUP BY x.account_id
  ),
  acct AS (
    SELECT p.root_id,
           COUNT(DISTINCT p.loc_id) FILTER (WHERE ${cur})::int AS ordering_locations,
           COUNT(DISTINCT p.loc_id)::int AS lifetime_ordering_locations,
           MAX(p.ship_date) FILTER (WHERE p.ship_date <= ${asOfSlot}::date) AS last_order,
           MIN(p.ship_date) AS first_order,
           COALESCE(SUM(p.revenue), 0) AS lifetime_revenue,
           COALESCE(SUM(p.revenue) FILTER (WHERE ${cur}), 0) AS period_revenue,
           COALESCE(SUM(p.revenue) FILTER (WHERE ${prior}), 0) AS prior_revenue,
           COUNT(*) FILTER (WHERE ${cur})::int AS period_orders,
           ARRAY_REMOVE(ARRAY_AGG(DISTINCT p.state_code), NULL) AS states,
           BOOL_OR(p.loc_id = p.root_id) AS root_orders
    FROM paid p
    GROUP BY p.root_id
  ),
  acct_rows AS (
    SELECT r.id, r.name, r.external_id AS hubspot_id,
           COALESCE(${industrySql("hr", "r")}, (SELECT MAX(x.industry) FROM loc_rows x WHERE x.account_id = r.id)) AS industry,
           ${hubspotTypeSql("hr", "r")} AS hubspot_type,
           (r.parent_account_id IS NULL AND COALESCE(k.child_locations, 0) = 0 AND NULLIF(btrim(r.chain_name), '') IS NOT NULL) AS no_parent_record,
           CASE rs.best_rank WHEN 1 THEN 'key' WHEN 2 THEN 'mature' WHEN 3 THEN 'new' WHEN 4 THEN 'at-risk' WHEN 5 THEN 'past' END AS status,
           ${storedStatusKeySql(hubspotTypeSql("hr", "r"))} AS hubspot_status,
           COALESCE(NULLIF(btrim(r.owner_name), ''), (SELECT MAX(x.owner) FROM loc_rows x WHERE x.account_id = r.id)) AS owner,
           GREATEST(COALESCE(k.child_locations, 0) + CASE WHEN ac.root_orders THEN 1 ELSE 0 END, ac.lifetime_ordering_locations) AS total_locations,
           ac.ordering_locations,
           ac.last_order, ac.first_order, ac.period_orders,
           ac.period_revenue, ac.prior_revenue, ac.lifetime_revenue,
           ac.states,
           COALESCE(sr.can_pods, 0) AS skus,
           COALESCE(sr.mix_pods, 0) AS mix_pods,
           COALESCE(sr.extract_pods, 0) AS extract_pods,
           COALESCE(sr.flakes_pods, 0) AS flakes_pods,
           COALESCE(sr.unreported, false) AS cans_unreported,
           ${podTotalSql("$1", POD_TYPES.can)} AS can_pods_of,
           ${podTotalSql("$1", POD_TYPES.drinkMix)} AS mix_pods_of,
           COALESCE(sr.formats, ARRAY[]::text[]) AS sku_formats,
           COALESCE(sr.others, ARRAY[]::text[]) AS other_products,
           COALESCE(rk.recent_keys, rk.all_keys, ARRAY[]::text[]) AS keys,
           ${asOfSlot}::text AS rr_as_of, rr.rr_monthly, rr.rr_too_early, rr.rr_counted, rr.rr_too_early_count, rr.rr_self,
           rr.rr_first, rr.rr_window, rr.rr_to_date
    FROM acct ac
    JOIN accounts r ON r.id = ac.root_id
    LEFT JOIN hubspot_industry hr ON hr.lookup_key = 'id:' || r.external_id
    LEFT JOIN kids k ON k.root_id = ac.root_id
    LEFT JOIN sku_root sr ON sr.root_id = ac.root_id
    LEFT JOIN root_keys rk ON rk.root_id = ac.root_id
    LEFT JOIN root_status rs ON rs.root_id = ac.root_id
    LEFT JOIN rr_root rr ON rr.root_id = ac.root_id
  )`;
  return { text, params, bind, asOfSlot };
}

function windowSql(col: string, from: string | null, to: string | null, bind: (value: unknown) => string) {
  const parts: string[] = [];
  if (from) parts.push(`${col} >= ${bind(from)}::date`);
  if (to) parts.push(`${col} <= ${bind(to)}::date`);
  return parts.length ? parts.join(" AND ") : "TRUE";
}

export { windowSql };
