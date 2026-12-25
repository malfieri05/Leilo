/**
 * Find New Leads (Lead Gen page): the Industry Types it can search and the rules for a usable store listing.
 * Changing `LEAD_TYPES` or a rule in src/lib/lead-finder/classify.ts needs a new store data load (docs/lead-finder.md).
 */

/** Order matters: each type's position is its bit in lead_places.kinds. Add new types at the end. */
export const LEAD_TYPES = [
  "C-Stores",
  "Liquor Store",
  "Smoke/Head Shop",
  "Kava Bars",
  "Independent Grocery",
  "Conventional Grocery",
  "Natural Chain Grocery",
  "Alternative Health",
  "Cafe/Coffee Shop",
  "On-Premise",
  "Non-Alcoholic Bottle Shop",
] as const;

export type LeadType = (typeof LEAD_TYPES)[number];

/** What the source lists under each type, for the info tip. */
export const LEAD_TYPE_NOTES: Record<LeadType, string> = {
  "C-Stores": "Convenience stores and gas stations. Not charging stations, propane, or a warehouse or grocery chain's fuel stop.",
  "Liquor Store": "Liquor stores and beer, wine and spirits stores, plus markets with liquor in the name.",
  "Smoke/Head Shop": "Tobacco, smoke and vape shops.",
  "Kava Bars": "Bars, lounges, cafes and shops with kava in the name.",
  "Independent Grocery": "Grocery, health food and organic stores and food markets that are not part of a chain of 10 or more.",
  "Conventional Grocery": "Grocery stores that are part of a chain of 10 or more, other than natural food chains.",
  "Natural Chain Grocery": "Natural food chains such as Whole Foods, Sprouts and Natural Grocers.",
  "Alternative Health": "Vitamin and supplement stores, health food stores, and shops with kratom, CBD, hemp or botanicals in the name.",
  "Cafe/Coffee Shop": "Coffee shops, cafes and tea rooms.",
  "On-Premise": "Bars, pubs, lounges and wine bars.",
  "Non-Alcoholic Bottle Shop": "Stores and bars with non-alcoholic, zero proof or similar in the name.",
};

/** Types that are grocery stores themselves, so distance to a grocery store says nothing. */
export const GROCERY_TYPES: readonly LeadType[] = ["Independent Grocery", "Conventional Grocery", "Natural Chain Grocery"];

/** Below this share of current customers found in the source data, the report warns. */
export const COVERAGE_WARNING = 0.7;

/** A listing counts as open when the source says open and is at least this sure, unless a state license proves it. */
export const OPEN_CONFIDENCE = 0.9;

/** States whose license file is checked, for liquor stores only. A liquor store there needs an active license. */
export const LICENSE_STATES = ["FL", "CA", "TX", "NY", "CO"] as const;
export type LicenseState = (typeof LICENSE_STATES)[number];

/** Most stores in one report. Past this the nearest ones to a customer are kept and the page says so. */
export const MAX_LEADS = 5000;

/** Largest report sent to the browser. Vercel refuses responses over 4.5 MB. */
export const MAX_REPORT_BYTES = 4_100_000;

/** Below this many customers in a state, its own share is shown but does not set off the warning. */
export const STATE_WARNING_CUSTOMERS = 10;

/** Saved reports kept for everyone. The oldest is removed when a new one is saved. */
export const MAX_SAVED_REPORTS = 100;
