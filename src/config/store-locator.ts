import type { DirectoryStatus } from "@/lib/directory/types";

/**
 * Customer types listed on the leilo.com Find Us locator. The Retailer Map opens with these selected, and the Find Us
 * comparison lists exactly these, so change them here and both follow.
 */
export const LOCATOR_LISTED_TYPES: readonly DirectoryStatus[] = ["key", "at-risk", "new", "mature"];

export function isListedOnLocator(type: DirectoryStatus | null | undefined) {
  return type != null && LOCATOR_LISTED_TYPES.includes(type);
}
