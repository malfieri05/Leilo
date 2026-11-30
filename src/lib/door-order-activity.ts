import type { Sql } from "@/lib/db";
import { normalizeDoorAddress, normalizeDoorLabel } from "@/lib/door-match-keys";
import type { DoorCommerceSnapshot } from "@/lib/door-commerce";
import type { StoreLocation } from "@/lib/store-location-types";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { NON_REVENUE_TAG_REGEX } from "@/lib/sources/revenue-classification";
import { retailerRevenueOrderSql } from "@/lib/sources/account-status";
import { addDays } from "@/lib/sources/sales-overview-model";

export type DoorAccountMatch = { accountId: string; lastShip: string };

export type AccountDoorIndex = {
  byName: Map<string, DoorAccountMatch>;
  byAddress: Map<string, DoorAccountMatch>;
};

/** @deprecated Use {@link AccountDoorIndex}. */
export type AccountLastShipIndex = AccountDoorIndex;

export type OrderActivityWindow = "all" | "90" | "150" | "180";

export async function loadAccountDoorIndex(sql: Sql, organizationId: string): Promise<AccountDoorIndex> {
  const paid = retailerRevenueOrderSql("$2");
  const rows = asRows(
    await sql.query(
      `SELECT a.id::text AS account_id, a.name, NULLIF(btrim(a.address), '') AS address, MAX(o.ship_date)::text AS last_ship
       FROM accounts a
       JOIN orders o ON o.account_id = a.id AND o.organization_id = a.organization_id
       WHERE a.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND ${paid}
         ${excludeDistributorAccountSql("a.name")}
       GROUP BY a.id, a.name, a.address`,
      [organizationId, NON_REVENUE_TAG_REGEX],
    ),
  );

  const byName = new Map<string, DoorAccountMatch>();
  const byAddress = new Map<string, DoorAccountMatch>();
  for (const row of rows) {
    const ship = dateOnly(row.last_ship);
    const accountId = text(row.account_id);
    if (!ship || !accountId) continue;
    const match = { accountId, lastShip: ship };
    const label = normalizeDoorLabel(text(row.name));
    if (label) mergeBest(byName, label, match);
    const street = normalizeDoorAddress(text(row.address));
    if (street) mergeBest(byAddress, street, match);
  }
  return { byName, byAddress };
}

export const loadAccountLastShipIndex = loadAccountDoorIndex;

export function matchAccountForDoor(
  door: Pick<StoreLocation, "name" | "address">,
  index: AccountDoorIndex,
): DoorAccountMatch | null {
  const byName = index.byName.get(normalizeDoorLabel(door.name));
  if (byName) return byName;
  const street = normalizeDoorAddress(door.address);
  if (!street) return null;
  return index.byAddress.get(street) ?? null;
}

export function lastShipForDoor(
  door: Pick<StoreLocation, "name" | "address">,
  index: AccountDoorIndex,
): string | null {
  return matchAccountForDoor(door, index)?.lastShip ?? null;
}

export function attachAccountDataToLocations(
  locations: StoreLocation[],
  index: AccountDoorIndex,
  commerce: Map<string, DoorCommerceSnapshot>,
): StoreLocation[] {
  return locations.map((door) => {
    const match = matchAccountForDoor(door, index);
    if (!match) return { ...door, lastShip: null, commerce: null };
    return {
      ...door,
      lastShip: match.lastShip,
      accountId: match.accountId,
      commerce: commerce.get(match.accountId) ?? null,
    };
  });
}

/** @deprecated Use {@link attachAccountDataToLocations}. */
export function attachLastShipToLocations(locations: StoreLocation[], index: AccountDoorIndex): StoreLocation[] {
  return attachAccountDataToLocations(locations, index, new Map());
}

export function doorOrderedWithin(lastShip: string | null | undefined, today: string, days: number) {
  if (!lastShip) return false;
  const floor = addDays(today, -days);
  return lastShip >= floor && lastShip <= today;
}

export function filterByOrderActivity(
  locations: StoreLocation[],
  window: OrderActivityWindow,
  today: string,
  customDays?: number,
): StoreLocation[] {
  if (window === "all") return locations;
  const days =
    window === "90" ? 90 : window === "150" ? 150 : window === "180" ? (customDays ?? 180) : customDays ?? 180;
  return locations.filter((door) => doorOrderedWithin(door.lastShip, today, days));
}

function mergeBest(map: Map<string, DoorAccountMatch>, key: string, match: DoorAccountMatch) {
  const prev = map.get(key);
  if (!prev || match.lastShip > prev.lastShip) map.set(key, match);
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