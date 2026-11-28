import type { Sql } from "@/lib/db";
import { normalizeDoorAddress, normalizeDoorLabel } from "@/lib/door-match-keys";
import type { StoreLocation } from "@/lib/store-locations";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { NON_REVENUE_TAG_REGEX } from "@/lib/sources/revenue-classification";
import { REVENUE_ORDER_SOURCE } from "@/lib/sources/revenue";
import { addDays } from "@/lib/sources/sales-overview-model";

export type AccountLastShipIndex = {
  byName: Map<string, string>;
  byAddress: Map<string, string>;
};

export type OrderActivityWindow = "all" | "90" | "150";

export async function loadAccountLastShipIndex(
  sql: Sql,
  organizationId: string,
): Promise<AccountLastShipIndex> {
  const rows = asRows(
    await sql.query(
      `SELECT a.name, NULLIF(btrim(a.address), '') AS address, MAX(o.ship_date)::text AS last_ship
       FROM accounts a
       JOIN orders o ON o.account_id = a.id AND o.organization_id = a.organization_id
       WHERE a.organization_id = $1
         AND o.source = $2
         AND o.revenue > 0
         AND NOT (o.tags ~* $3)
         AND o.ship_date IS NOT NULL
         ${excludeDistributorAccountSql("a.name")}
       GROUP BY a.id, a.name, a.address`,
      [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX],
    ),
  );

  const byName = new Map<string, string>();
  const byAddress = new Map<string, string>();
  for (const row of rows) {
    const ship = dateOnly(row.last_ship);
    if (!ship) continue;
    const label = normalizeDoorLabel(text(row.name));
    if (label) mergeMax(byName, label, ship);
    const street = normalizeDoorAddress(text(row.address));
    if (street) mergeMax(byAddress, street, ship);
  }
  return { byName, byAddress };
}

export function lastShipForDoor(
  door: Pick<StoreLocation, "name" | "address">,
  index: AccountLastShipIndex,
): string | null {
  const byName = index.byName.get(normalizeDoorLabel(door.name));
  if (byName) return byName;
  const street = normalizeDoorAddress(door.address);
  if (!street) return null;
  return index.byAddress.get(street) ?? null;
}

export function attachLastShipToLocations(
  locations: StoreLocation[],
  index: AccountLastShipIndex,
): StoreLocation[] {
  return locations.map((door) => ({
    ...door,
    lastShip: lastShipForDoor(door, index),
  }));
}

export function doorOrderedWithin(lastShip: string | null | undefined, today: string, days: 90 | 150) {
  if (!lastShip) return false;
  const floor = addDays(today, -days);
  return lastShip >= floor && lastShip <= today;
}

export function filterByOrderActivity(
  locations: StoreLocation[],
  window: OrderActivityWindow,
  today: string,
): StoreLocation[] {
  if (window === "all") return locations;
  const days = window === "90" ? 90 : 150;
  return locations.filter((door) => doorOrderedWithin(door.lastShip, today, days));
}

function mergeMax(map: Map<string, string>, key: string, ship: string) {
  const prev = map.get(key);
  if (!prev || ship > prev) map.set(key, ship);
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}

function dateOnly(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && value) return value.slice(0, 10);
  return null;
}