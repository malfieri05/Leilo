import { isDistributorIndustry } from "@/config/distributor-industries";
import { LOCATOR_LISTED_TYPES } from "@/config/store-locator";
import { dataGeneration } from "@/lib/data-generation";
import { getSql, hasDatabase } from "@/lib/db";
import type { DirectoryStatus } from "@/lib/directory/types";
import { cachedRetailerMapFor } from "@/lib/retailer-map-load";
import { regionStates, type RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * Active customers, counted in LOCATIONS: the Retailer Map's doors (retailer-map.ts) whose HubSpot Type is Key, Mature,
 * New or At Risk Customer, the same rule as the Find Us list (store-locator.ts). Self-distribution stores count, with
 * their parent's Type when their own is blank; distributors and chain parents that do not order do not. Companies with a
 * distributor or sub-distributor Industry Type (`distributor-industries.ts`) are left out whatever their HubSpot Type.
 *
 * The HubSpot Type is today's: HubSpot keeps no history here, so `asOf` only sets the as-of day for the rest of the
 * map's data. The territory is the company's state. For the Goals page. Counted from the Retailer Map's shared result
 * for the data version, so it costs nothing once the map is cached. Null when there is no database, like
 * avgRevenuePerLocation.
 */
export type ActiveCustomerCount = {
  territory: RegionKey;
  asOf: string;
  /** Locations with an active customer type. */
  locations: number;
  byType: Record<"key" | "mature" | "new" | "at-risk", number>;
};

export async function activeCustomerCount({ territory, asOf }: { territory: RegionKey; asOf: string }): Promise<ActiveCustomerCount | null> {
  const all = await activeCustomerCounts({ asOf });
  return all ? all[territory] : null;
}

/** All three territories from one read of the map. */
export async function activeCustomerCounts({ asOf }: { asOf: string }): Promise<Record<RegionKey, ActiveCustomerCount> | null> {
  if (!hasDatabase() || !getSql()) return null;
  const map = await dataGeneration().then((generation) => cachedRetailerMapFor(generation, asOf));
  return {
    nationwide: countActive(map.doors, "nationwide", asOf),
    southeast: countActive(map.doors, "southeast", asOf),
    california: countActive(map.doors, "california", asOf),
  };
}

/** Pure: the count from a list of doors. */
export function countActive(
  doors: readonly { customerType?: DirectoryStatus | null; region: string; industryType?: string | null }[],
  territory: RegionKey,
  asOf: string,
): ActiveCustomerCount {
  const states = regionStates(territory);
  const byType = { key: 0, mature: 0, new: 0, "at-risk": 0 };
  for (const door of doors) {
    const type = door.customerType;
    if (!type || !LOCATOR_LISTED_TYPES.includes(type) || type === "past") continue;
    if (isDistributorIndustry(door.industryType)) continue;
    if (states && !states.includes(door.region)) continue;
    byType[type as keyof typeof byType] += 1;
  }
  return { territory, asOf, locations: byType.key + byType.mature + byType.new + byType["at-risk"], byType };
}
