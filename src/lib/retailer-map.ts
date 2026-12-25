import type { Sql } from "@/lib/db";
import { loadAccountCommerceMap } from "@/lib/door-commerce";
import { companyLocationHref } from "@/lib/directory/links";
import { statusFromKey } from "@/lib/directory/rows";
import { buildCtes, hubspotTypeSql, industrySql, storedStatusKeySql } from "@/lib/directory/sql";
import { distributorIndustryPredicate } from "@/lib/sources/direct-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import type { DirectoryScope } from "@/lib/directory/types";
import { runRateSql, runRateWindow, tooEarlySql } from "@/lib/run-rate";
import { addDays, cityFromAccountAddress } from "@/lib/sources/sales-overview-model";
import { SELF_CHAIN_CTE } from "@/lib/sources/self-distribution";
import { normalizeStateCode } from "@/lib/sources/landed-state";
import type { StoreLocation } from "@/lib/store-location-types";

/**
 * Retailer Map doors, also the Find Us list and the active customer count (customer-count.ts).
 *
 * The customer type is the HubSpot company Type: Key Customer, Mature Customer (and the older plain CUSTOMER), New
 * Customer, At Risk Customer, Past Customer. ARK's order-based type is only a check, on Data issues (Customer type
 * mismatch). A door is a HubSpot store company with one of those types:
 * - every location with a paid order (the Locations list's rules), and
 * - a company with no paid order whose Type is one of them, unless it is a distributor or a chain parent that does
 *   not order (a parent is an account; its stores are the locations), and
 * - every store under a self-distribution chain (self-distribution.ts). One with a blank Type takes its parent's.
 * Pins are the company's own, else its Census address match. Revenue is the last 12 months of paid HubSpot orders,
 * top SKUs come from the same orders, and the run rate is src/lib/run-rate.ts. A self-distribution store shows the
 * chain's last order. Ordering locations with none of the types are counted in `untyped`.
 * Nothing here reads the Leilo locations sheet.
 */
export type RetailerMapData = {
  /** Every ordering location with a customer type, pinned or not. */
  doors: StoreLocation[];
  /** Ordering locations left out because their HubSpot Type is none of the five (Key, At risk, New, Mature, Past). */
  untyped: number;
  hubspotSyncedAt: string | null;
};

export async function queryRetailerMap(sql: Sql, organizationId: string, today: string): Promise<RetailerMapData> {
  const from = addDays(today, -365);
  const scope: DirectoryScope = {
    region: "nationwide",
    range: "custom",
    periodLabel: "Last 12 months",
    from,
    to: today,
    compareFrom: null,
    compareTo: null,
    today,
    asOf: today,
  };
  const ctes = buildCtes({ organizationId, scope, rootId: null, locationId: null });
  const rrWindow = runRateWindow(today);
  const rrSlots = { asOf: ctes.asOfSlot, from: ctes.bind(rrWindow.from) };
  const [rows, commerce, synced] = await Promise.all([
    sql.query(
      `${ctes.text},
       ${SELF_CHAIN_CTE},
       chain AS (
         SELECT s.root_id, r.last_order FROM self_chain s JOIN acct_rows r ON r.id = s.root_id
       ),
       -- Every HubSpot company's own Type, mapped to the five customer types (NULL for anything else).
       hs AS (
         SELECT a.id, t.root_id, a.parent_account_id, ${industrySql("h", "a")} AS industry,
                ${storedStatusKeySql(hubspotTypeSql("h", "a"))} AS own_type,
                (${distributorIndustryPredicate()}) OR NOT (TRUE ${excludeDistributorAccountSql("a")}) AS distributor
         FROM tree t
         JOIN accounts a ON a.id = t.id
         LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
       ),
       parents AS (SELECT DISTINCT root_id FROM tree WHERE id <> root_id),
       typed AS (
         SELECT x.id, x.root_id, x.industry, x.distributor,
                CASE WHEN c.root_id IS NOT NULL THEN COALESCE(x.own_type, p.own_type, r.own_type) ELSE x.own_type END AS status,
                c.root_id IS NOT NULL AS self_distribution,
                pa.root_id IS NOT NULL AS is_parent
         FROM hs x
         LEFT JOIN parents pa ON pa.root_id = x.id
         LEFT JOIN chain c ON c.root_id = x.root_id
         LEFT JOIN hs p ON p.id = x.parent_account_id
         LEFT JOIN hs r ON r.id = x.root_id
       ),
       -- A store of a self-distribution chain with no orders of its own: the chain's run rate ÷ its active locations.
       rr_chain AS (
         SELECT c.root_id,
                ${runRateSql({ first: "c.rr_first", window: "c.rr_window", toDate: "c.rr_to_date" }, rrSlots)} / GREATEST(n.active, 1) AS rr_monthly,
                ${tooEarlySql("c.rr_first", rrSlots.asOf)} AS rr_too_early
         FROM rr_self_in c JOIN rr_self_n n ON n.root_id = c.root_id
       ),
       store AS (
         SELECT y.id, a.name, a.address, NULLIF(a.state_code, '') AS state, COALESCE(x.industry, y.industry) AS industry,
                COALESCE(x.period_revenue, 0) AS period_revenue, y.status,
                CASE WHEN y.self_distribution THEN c.last_order ELSE x.last_order END AS last_order,
                y.self_distribution,
                CASE WHEN x.id IS NULL THEN rc.rr_monthly ELSE x.rr_monthly END AS rr_monthly,
                CASE WHEN x.id IS NULL THEN rc.rr_too_early ELSE x.rr_too_early END AS rr_too_early,
                x.id IS NOT NULL AS ordering
         FROM typed y
         JOIN accounts a ON a.id = y.id
         LEFT JOIN loc_rows x ON x.id = y.id
         LEFT JOIN chain c ON c.root_id = y.root_id
         LEFT JOIN rr_chain rc ON rc.root_id = y.root_id
         WHERE x.id IS NOT NULL
            OR (y.self_distribution AND y.id <> y.root_id)
            OR (y.status IS NOT NULL AND NOT y.is_parent AND NOT y.distributor)
       )
       SELECT x.id::text AS id, x.name, x.address, x.state, a.region, x.industry, x.status, x.self_distribution, x.ordering,
              x.last_order::text AS last_order, x.period_revenue, x.rr_monthly, x.rr_too_early,
              COALESCE(CASE WHEN a.geocode_query <> '' THEN a.lat END, g.lat) AS lat,
              COALESCE(CASE WHEN a.geocode_query <> '' THEN a.lng END, g.lng) AS lng
       FROM store x
       JOIN accounts a ON a.id = x.id
       LEFT JOIN location_geocodes g
         ON g.organization_id = a.organization_id AND g.account_id = a.id AND g.status = 'matched'
       ORDER BY x.state NULLS LAST, lower(x.name)`,
      ctes.params,
    ),
    loadAccountCommerceMap(sql, organizationId, from, today),
    sql.query(
      `SELECT MAX(r.finished_at) AS finished_at
       FROM sync_runs r
       JOIN source_connections c ON c.id = r.connection_id
       WHERE c.organization_id = $1 AND c.source = 'hubspot' AND r.status = 'ok'`,
      [organizationId],
    ),
  ]);
  const list = Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  const doors = list.filter((row) => row.status != null).map((row) => toDoor(row, commerce));
  const untyped = list.filter((row) => row.status == null && row.ordering === true).length;
  return { doors, untyped, hubspotSyncedAt: syncTime(synced) };
}

export function toDoor(
  row: Record<string, unknown>,
  commerce: Map<string, { periodLabel: string; revenue: number; skus: { sku: string; revenue: number }[] }>,
): StoreLocation {
  const id = text(row.id);
  const address = text(row.address);
  const state = text(row.state) || normalizeStateCode(text(row.region)) || text(row.region);
  const lat = num(row.lat);
  const lng = num(row.lng);
  const revenue = Number(row.period_revenue ?? 0) || 0;
  const skus = commerce.get(id)?.skus ?? [];
  return {
    id,
    name: text(row.name) || "Unnamed location",
    address,
    city: cityFromAccountAddress(address) ?? "",
    region: state,
    lat: lat ?? Number.NaN,
    lng: lng ?? Number.NaN,
    accountId: id,
    href: companyLocationHref(id),
    lastShip: text(row.last_order).slice(0, 10) || null,
    customerType: statusFromKey(row.status),
    industryType: text(row.industry) || null,
    ...(row.self_distribution === true ? { selfDistribution: true } : {}),
    runRate: row.rr_monthly == null ? null : { monthly: Number(row.rr_monthly) || 0, tooEarly: row.rr_too_early === true },
    commerce: revenue > 0 || skus.length ? { periodLabel: "Last 12 months", revenue, skus } : null,
  };
}

function syncTime(value: unknown) {
  const row = Array.isArray(value) ? (value[0] as { finished_at?: unknown } | undefined) : undefined;
  const at = row?.finished_at;
  if (at instanceof Date) return at.toISOString();
  return typeof at === "string" && at ? at : null;
}

function text(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  return String(value).trim();
}

function num(value: unknown) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
