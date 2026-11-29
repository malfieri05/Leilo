import type { OrderingMethod } from "@/lib/sources/types";

export type HubSpotThroughOrder = {
  orderingMethod: Extract<OrderingMethod, "KEHE" | "DSD">;
  direction: "through";
};

/** HubSpot order names Weston uses for distributor sales to retailers. */
export function classifyHubSpotChannelOrder(name: string | null | undefined): HubSpotThroughOrder | null {
  const trimmed = (name ?? "").trim();
  if (/^#?K-/i.test(trimmed)) return { orderingMethod: "KEHE", direction: "through" };
  if (/^#?DSD-/i.test(trimmed)) return { orderingMethod: "DSD", direction: "through" };
  return null;
}

/**
 * Sales through to retailers. HubSpot `#K-` / `#DSD-` orders win once any exist.
 * Uploaded KEHE and DSD reports stay in place until that weekly HubSpot pull lands.
 */
export function channelThroughPredicate(channel: "KEHE" | "DSD", alias = "o") {
  const fileSource = channel === "KEHE" ? `${alias}.source = 'kehe'` : `${alias}.source IN ('dsd', 'encompass')`;
  return `${alias}.direction = 'through'
    AND COALESCE(${alias}.revenue, 0) > 0
    AND (
      (${alias}.source = 'hubspot' AND ${alias}.ordering_method = '${channel}')
      OR (
        ${fileSource}
        AND NOT EXISTS (
          SELECT 1 FROM orders hubspot_through
          WHERE hubspot_through.organization_id = ${alias}.organization_id
            AND hubspot_through.source = 'hubspot'
            AND hubspot_through.ordering_method = '${channel}'
            AND hubspot_through.direction = 'through'
            AND COALESCE(hubspot_through.revenue, 0) > 0
        )
      )
    )`;
}
