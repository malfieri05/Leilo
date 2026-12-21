/**
 * POD (point of distribution) rules for the Accounts, Locations and Distributors pages. Edit this file, not the code.
 *
 * Which Master SKU a HubSpot line item is comes from the SKU crosswalk Google Sheet (GOOGLE_SHEET_SKU_CROSSWALK_ID).
 * This file says what each Master SKU counts as. Names must match the sheet's "Master SKU" column exactly.
 * Changes apply on the next HubSpot or Google Sheets sync, which re-reads the sheet.
 */

/** The six can flavors. PODs = how many of these a location carries (0 to 6). */
export const POD_FLAVORS = [
  "Raspberry Hibiscus",
  "Blackberry Orange",
  "Tangerine Mango",
  "Pina Colada",
  "Lime Margarita",
  "Moscow Mule",
] as const;

/** Codes the sheet's Flavor column uses for variety packs, such as "RH / BO / TM". */
export const FLAVOR_CODES: Record<string, (typeof POD_FLAVORS)[number]> = {
  RH: "Raspberry Hibiscus",
  BO: "Blackberry Orange",
  TM: "Tangerine Mango",
  PC: "Pina Colada",
  LM: "Lime Margarita",
  MM: "Moscow Mule",
};

/** The sheet's Product Type for cans. Every other product type is listed as "other products". */
export const CAN_PRODUCT_TYPE = "Cans/RTDs";

/** Never counted as a POD, format or other product, and never suggested. Their orders stay in revenue. */
export const NOT_COUNTED_SKUS = [
  "Variety Sampler",
  "Assorted – Flavor Not Reported (DSD)",
  "Luna Sleep – Single Can",
  "Luna Sleep – 4-Pack",
];

/** Retired. Their flavors still count as PODs, but they are not shown as a format and never suggested. */
export const RETIRED_SKUS = ["General Variety (72-pack, retired)", "Pina Colada Variety (72-pack, retired)"];

/** Formats shown under the POD count, in this order. */
export const FORMATS = {
  single: "Single cans",
  fourPack: "4-packs",
  classic: "Classic Variety",
  mocktail: "Mocktail Variety",
} as const;
export const FORMAT_ORDER: string[] = Object.values(FORMATS);

/** The sheet's Format column for single cans and 4-packs, and the Master SKUs of the active variety packs. */
export const SINGLE_CAN_FORMAT = "Single Can";
export const FOUR_PACK_FORMAT = "4-Pack";
export const VARIETY_FORMATS: Record<string, string> = {
  "Classic Variety": FORMATS.classic,
  "Mocktail Variety": FORMATS.mocktail,
};

/** Non-can products suggested in "Not carried" when missing. */
export const UPSELL_OTHER_SKUS = ["Drink Mix Berry – Single Stick", "Drink Mix Lemon Lime – Single Stick"];
