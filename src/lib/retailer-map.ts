import type { Sql } from "@/lib/db";
import { loadAccountCommerceMap } from "@/lib/door-commerce";
import { companyLocationHref } from "@/lib/directory/links";
import { statusFromKey } from "@/lib/directory/rows";
import { buildCtes } from "@/lib/directory/sql";
import type { DirectoryScope } from "@/lib/directory/types";
import { addDays, cityFromAccountAddress } from "@/lib/sources/sales-overview-model";
import { normalizeStateCode } from "@/lib/sources/landed-state";
import type { StoreLocation } from "@/lib/store-location-types";

/**
 * Retailer Map doors: the HubSpot store companies the rest of ARK counts as locations (a paid order in any channel,
 * same rules as the Locations list), at the coordinates the DSD map and distributor list use (the company's own pin,
 * else its Census address match). Customer type, industry type and last order come from the Locations list query;
 * revenue is the last 12 months of paid HubSpot orders, and top SKUs come from the same orders.
 * Only locations with one of the five customer types are doors; the rest are counted in `untyped`.
 * Nothing here reads the Leilo locations sheet.
 */
export type RetailerMapData = {
  doors: StoreLocation[];
  /** Every ordering location with a customer type, pinned or not. */
  total: number;
  /** Ordering locations left out because they have no customer type (Key, At risk, New, Mature or Past). */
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
  const [rows, commerce, synced] = await Promise.all([
    sql.query(
      `${ctes.text}
       SELECT x.id::text AS id, x.name, x.address, x.state, a.region, x.industry, x.status,
              x.last_order::text AS last_order, x.period_revenue,
              COALESCE(CASE WHEN a.geocode_query <> '' THEN a.lat END, g.lat) AS lat,
              COALESCE(CASE WHEN a.geocode_query <> '' THEN a.lng END, g.lng) AS lng
       FROM loc_rows x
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
  const all = list.map((row) => toDoor(row, commerce));
  const doors = all.filter((door) => door.customerType);
  return { doors, total: doors.length, untyped: all.length - doors.length, hubspotSyncedAt: syncTime(synced) };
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
