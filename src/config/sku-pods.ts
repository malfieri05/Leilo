/**
 * POD (point of distribution) settings for the directory and Sales overview pages.
 *
 * What each Master SKU counts as comes from the SKU crosswalk Google Sheet (GOOGLE_SHEET_SKU_CROSSWALK_ID), "SKU
 * Crosswalk" tab: "POD flavors" (semicolon-separated), "POD type" (Can or Drink mix) and "Status" (Active, Retired,
 * Sample, Non-product). Edit the sheet, not the code; the next HubSpot or Google Sheets sync re-reads it.
 * This file only holds the sheet's own words the app matches on and the order formats are shown in.
 */

/**
 * The sheet's "POD type" values. "Drink mix" flavors are shown as Kava powder PODs. Can, Kava powder, Kava extract and
 * Kava flakes PODs are always counted apart, never added together.
 */
export const POD_TYPES = { can: "Can", drinkMix: "Drink mix" } as const;
export type PodType = (typeof POD_TYPES)[keyof typeof POD_TYPES];

/**
 * The sheet's "Product Type" values for the two one-per-location PODs: a location that bought any paid line of this
 * product type counts 1 Kava extract or Kava flakes POD.
 */
export const PRODUCT_PODS = { extract: "Kava Extract", flakes: "Kava Flakes" } as const;

/** The sheet's "Status" value for items that can be suggested under "Not carried". */
export const ACTIVE_STATUS = "Active";

/** The sheet's Product Type for cans. Active cans with no POD flavors are cans whose flavor was not reported. */
export const CAN_PRODUCT_TYPE = "Cans/RTDs";

/** Format labels for the sheet's "Format" column. Variety packs use their Master SKU as the label. */
export const FORMAT_LABELS: Record<string, string> = {
  "Single Can": "Single cans",
  "4-Pack": "4-packs",
  "Drink Mix Stick": "Kava powder sticks",
};
export const VARIETY_FORMAT = "Variety Pack";
export const SINGLE_CANS = "Single cans";
export const FOUR_PACKS = "4-packs";

/** Formats are listed in this order; any other label follows, A to Z. */
export const FORMAT_ORDER = ["Single cans", "4-packs", "Classic Variety", "Mocktail Variety", "Kava powder sticks", "Drink Mix Variety (60-pack)"];

/** Velocity, POD growth and PODs gained or lost: a POD stays active this many days after its last paid order, like customer status. */
export const POD_ACTIVE_DAYS = 180;
