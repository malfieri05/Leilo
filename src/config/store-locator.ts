import type { DirectoryStatus } from "@/lib/directory/types";

/**
 * Customer types listed on the leilo.com Find Us locator. The Retailer Map opens with these selected, and the Find Us
 * comparison lists exactly these, so change them here and both follow.
 */
export const LOCATOR_LISTED_TYPES: readonly DirectoryStatus[] = ["key", "at-risk", "new", "mature"];

/** HubSpot Type of a store that stays on Find Us while ARK has no paid order for it (Weston, Dec 24, 2026). */
export const LOCATOR_KEPT_HUBSPOT_TYPES: readonly string[] = ["Key Customer", "CUSTOMER", "Mature Customer", "New Customer", "At Risk Customer"];

export function isListedOnLocator(type: DirectoryStatus | null | undefined) {
  return type != null && LOCATOR_LISTED_TYPES.includes(type);
}
