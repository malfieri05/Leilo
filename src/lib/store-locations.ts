import snapshot from "./leilo-stores.json";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, type Sql } from "@/lib/db";
import { loadAccountCommerceMap } from "@/lib/door-commerce";
import { attachAccountDataToLocations, loadAccountDoorIndex } from "@/lib/door-order-activity";
import { countActiveLocatorDoors } from "@/lib/sources/locator/active-door-count";
import { storeLocatorActiveDays } from "@/lib/sources/locator/config";
import { addDays } from "@/lib/sources/sales-overview-model";
import { mergeSheetLocationsWithSnapshot } from "@/lib/store-locations-merge";
import { storeRegionsFrom, type StoreLocation, type StoreLocationBundle } from "@/lib/store-location-types";

export type { StoreLocation, StoreLocationBundle };
export { storeRegionsFrom };

const jsonLocations = snapshot as StoreLocation[];

async function locatorSyncedAt(sql: Sql, organizationId: string) {
  const rows = await sql.query(
    `SELECT MAX(s.finished_at) AS synced_at
     FROM store_locator_doors d
     JOIN sync_runs s ON s.id = d.sync_run_id AND s.status = 'ok'
     WHERE d.organization_id = $1`,
    [organizationId],
  );
  const row = Array.isArray(rows) ? (rows[0] as { synced_at?: unknown } | undefined) : undefined;
  return row?.synced_at ? String(row.synced_at) : null;
}

/** @deprecated Use loadStoreLocations in server code. Static Closeby snapshot for fallback only. */
export const storeLocations = jsonLocations;

export const storeRegions = storeRegionsFrom(jsonLocations);

export async function loadStoreLocations(): Promise<StoreLocationBundle> {
  if (!hasDatabase()) {
    return { locations: jsonLocations, source: "snapshot", syncedAt: null, total: jsonLocations.length };
  }
  const sql = getSql();
  if (!sql) {
    return { locations: jsonLocations, source: "snapshot", syncedAt: null, total: jsonLocations.length };
  }
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const [rows, syncedAt] = await Promise.all([
      sql.query(
        `SELECT d.door_key, d.name, d.address, d.city, d.region, d.channel, d.website, d.phone, d.hours,
                d.lat, d.lng, d.last_updated
         FROM store_locator_doors d
         WHERE d.organization_id = $1
         ORDER BY d.region, d.city, d.name`,
        [organizationId],
      ),
      locatorSyncedAt(sql, organizationId),
    ]);
    const records = Array.isArray(rows) ? rows : [];
    if (records.length === 0) {
      return { locations: jsonLocations, source: "snapshot", syncedAt: null, total: jsonLocations.length };
    }
    const sheetRows = records.map(rowFromDb);
    const merged = mergeSheetLocationsWithSnapshot(sheetRows, jsonLocations);
    if (merged.length === 0) {
      return { locations: jsonLocations, source: "snapshot", syncedAt, total: jsonLocations.length };
    }
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const [index, commerce] = await Promise.all([
      loadAccountDoorIndex(sql, organizationId),
      loadAccountCommerceMap(sql, organizationId, addDays(today, -365), today),
    ]);
    const withActivity = attachAccountDataToLocations(merged, index, commerce);
    return { locations: withActivity, source: "sheet", syncedAt, total: sheetRows.length };
  } catch {
    return { locations: jsonLocations, source: "snapshot", syncedAt: null, total: jsonLocations.length };
  }
}

export async function loadLocatorTable(): Promise<
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      source: "sheet" | "snapshot";
      syncedAt: string | null;
      rows: StoreLocation[];
      regions: string[];
      channels: string[];
      activeDays: number;
      activeCount: number;
    }
> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const [result, syncedAt] = await Promise.all([
      sql.query(
        `SELECT door_key, name, address, city, region, channel, website, phone, hours, lat, lng, last_updated
         FROM store_locator_doors
         WHERE organization_id = $1
         ORDER BY region, city, name`,
        [organizationId],
      ),
      locatorSyncedAt(sql, organizationId),
    ]);
    const records = Array.isArray(result) ? result : [];
    if (records.length === 0) {
      const fallback = jsonLocations.map((row) => ({ ...row, channel: null, lastUpdated: null }));
      return {
        state: "ready",
        source: "snapshot",
        syncedAt: null,
        rows: fallback,
        regions: storeRegionsFrom(fallback),
        channels: [],
        activeDays: storeLocatorActiveDays(),
        activeCount: 0,
      };
    }
    const sheetRows = records.map((raw) => rowFromDb(raw as Record<string, unknown>));
    const rows = sheetRows.map((mapped) => ({
      ...mapped,
      lat: mapped.lat ?? NaN,
      lng: mapped.lng ?? NaN,
    }));
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const { activeDays, active, enriched } = await countActiveLocatorDoors(sql, organizationId, rows, today);
    return {
      state: "ready",
      source: "sheet",
      syncedAt,
      rows: enriched,
      regions: storeRegionsFrom(enriched),
      channels: [...new Set(enriched.map((row) => row.channel).filter(Boolean) as string[])].sort(),
      activeDays,
      activeCount: active,
    };
  } catch (error) {
    return { state: "error", message: error instanceof Error ? error.message : "Could not load locations." };
  }
}

function rowFromDb(row: Record<string, unknown>) {
  return {
    id: String(row.door_key ?? ""),
    name: String(row.name ?? ""),
    address: String(row.address ?? ""),
    city: String(row.city ?? ""),
    region: String(row.region ?? ""),
    lat: row.lat == null ? undefined : Number(row.lat),
    lng: row.lng == null ? undefined : Number(row.lng),
    channel: row.channel ? String(row.channel) : null,
    website: row.website ? String(row.website) : null,
    phone: row.phone ? String(row.phone) : null,
    hours: row.hours ? String(row.hours) : null,
    lastUpdated: row.last_updated ? String(row.last_updated) : null,
  };
}