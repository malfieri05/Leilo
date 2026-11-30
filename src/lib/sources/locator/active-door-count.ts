import type { Sql } from "@/lib/db";
import {
  attachAccountDataToLocations,
  doorOrderedWithin,
  loadAccountDoorIndex,
} from "@/lib/door-order-activity";
import type { StoreLocation } from "@/lib/store-location-types";
import { storeLocatorActiveDays } from "@/lib/sources/locator/config";

export async function countActiveLocatorDoors(sql: Sql, organizationId: string, doors: StoreLocation[], today: string) {
  const activeDays = storeLocatorActiveDays();
  const index = await loadAccountDoorIndex(sql, organizationId);
  const enriched = attachAccountDataToLocations(doors, index, new Map());
  const active = enriched.filter((door) => doorOrderedWithin(door.lastShip, today, activeDays));
  return { activeDays, active: active.length, total: doors.length, enriched };
}