import type { OrderingMethod } from "@/lib/sources/types";
import { classifyHubSpotOverviewOrder } from "@/lib/sources/hubspot-sales-segment";

export type HubSpotThroughOrder = {
  orderingMethod: Extract<OrderingMethod, "KEHE" | "DSD" | "UNFI">;
  direction: "through";
};

/** HubSpot order names for distributor sales through to retailers. */
export function classifyHubSpotChannelOrder(name: string | null | undefined): HubSpotThroughOrder | null {
  const classified = classifyHubSpotOverviewOrder({
    orderName: name,
    companyName: null,
    companyIndustryType: null,
  });
  if (classified.direction !== "through") return null;
  if (classified.orderingMethod !== "KEHE" && classified.orderingMethod !== "DSD" && classified.orderingMethod !== "UNFI") {
    return null;
  }
  return { orderingMethod: classified.orderingMethod, direction: "through" };
}

/** Sales through to retailers: HubSpot `#K-`, `#DSD-`, and `#U-` only. */
export function channelThroughPredicate(channel: "KEHE" | "DSD" | "UNFI", alias = "o") {
  return `${alias}.source = 'hubspot'
    AND ${alias}.direction = 'through'
    AND ${alias}.ordering_method = '${channel}'
    AND COALESCE(${alias}.revenue, 0) <> 0`;
}
