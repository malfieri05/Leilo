import { cacheLife, cacheTag } from "next/cache";
import { LOCATOR_LISTED_TYPES } from "@/config/store-locator";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";
import type { DirectoryStatus } from "@/lib/directory/types";
import { queryRetailerMap } from "@/lib/retailer-map";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { regionStates, type RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * Active customers, counted in LOCATIONS: the Retailer Map's doors (retailer-map.ts) whose HubSpot Type is Key, Mature,
 * New or At Risk Customer, the same rule as the Find Us list (store-locator.ts). Self-distribution stores count, with
 * their parent's Type when their own is blank; distributors and chain parents that do not order do not.
 *
 * The HubSpot Type is today's: HubSpot keeps no history here, so `asOf` only sets the as-of day for the rest of the
 * map's data. The territory is the company's state. For the Goals page.
 */
export type ActiveCustomerCount = {
  territory: RegionKey;
  asOf: string;
  /** Locations with an active customer type. */
  locations: number;
  byType: Record<"key" | "mature" | "new" | "at-risk", number>;
};

export async function activeCustomerCount({ territory, asOf }: { territory: RegionKey; asOf: string }): Promise<ActiveCustomerCount> {
  if (!hasDatabase() || !getSql()) throw new Error("The database is not connected.");
  return dataGeneration().then((generation) => activeCustomerCountFor(generation, territory, asOf));
}

async function activeCustomerCountFor(generation: number, territory: RegionKey, asOf: string): Promise<ActiveCustomerCount> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const map = await queryRetailerMap(sql, await leiloOrganizationId(sql), asOf);
  return countActive(map.doors, territory, asOf);
}

/** Pure: the count from a list of doors. */
export function countActive(
  doors: readonly { customerType?: DirectoryStatus | null; region: string }[],
  territory: RegionKey,
  asOf: string,
): ActiveCustomerCount {
  const states = regionStates(territory);
  const byType = { key: 0, mature: 0, new: 0, "at-risk": 0 };
  for (const door of doors) {
    const type = door.customerType;
    if (!type || !LOCATOR_LISTED_TYPES.includes(type) || type === "past") continue;
    if (states && !states.includes(door.region)) continue;
    byType[type as keyof typeof byType] += 1;
  }
  return { territory, asOf, locations: byType.key + byType.mature + byType.new + byType["at-risk"], byType };
}
