import type { PodKind } from "@/lib/pods/events";

/**
 * Product Fit: which never-ordered product types POD Gaps flags as a "product opportunity" for each HubSpot Industry
 * Type (`industry_type`). Admins change the rules on Admin > Product Fit; these are the starting rules ("Reset to
 * starting rules" goes back to them) and the rule for any Industry Type not listed.
 *
 * - always: a fit. Flag it whenever the location never ordered it.
 * - never: not a fit. Never flag it.
 * - auto: a fit when at least PRODUCT_FIT_DEFAULTS.minAdoption of the Industry Type's active locations bought it in
 *   the last 12 months, and the Industry Type has at least PRODUCT_FIT_DEFAULTS.minActive active locations.
 */
export type FitRule = "always" | "auto" | "never";
export const FIT_RULES: readonly FitRule[] = ["always", "auto", "never"];
export const FIT_RULE_LABELS: Record<FitRule, string> = { always: "Always", auto: "Auto", never: "Never" };

/** Peer adoption threshold (a share, 0.15 = 15%) and the fewest active locations an Industry Type needs for Auto. */
export const PRODUCT_FIT_DEFAULTS = { minAdoption: 0.15, minActive: 10 } as const;

/** Active location: a paid order in the last 90 days. Adoption: bought the product type in the last 12 months. */
export const FIT_ACTIVE_DAYS = 90;
export const FIT_ADOPTION_DAYS = 365;

type Rules = Record<PodKind, FitRule>;
const ALL_AUTO: Rules = { can: "auto", powder: "auto", extract: "auto", flakes: "auto" };
const KAVA_BAR: Rules = { can: "always", powder: "always", extract: "always", flakes: "always" };
const GROCERY: Rules = { can: "always", powder: "auto", extract: "never", flakes: "never" };
const CANS_ONLY: Rules = { can: "always", powder: "never", extract: "never", flakes: "never" };
const WELLNESS: Rules = { can: "always", powder: "auto", extract: "auto", flakes: "auto" };

/**
 * Starting rules by Industry Type value, as spelled in HubSpot (compared without case). Natural Chain Grocery is
 * Sprouts and other natural chains; Conventional Grocery the conventional chains.
 */
export const STARTING_FIT_RULES: Record<string, Rules> = {
  "Kava Bars": KAVA_BAR,
  "Independent Grocery": GROCERY,
  "Natural Chain Grocery": GROCERY,
  "Conventional Grocery": GROCERY,
  "Liquor Store": CANS_ONLY,
  "Non-Alcoholic Bottle Shop": GROCERY,
  "C-Stores": CANS_ONLY,
  "Smoke/Head Shop": WELLNESS,
  "Alternative Health": WELLNESS,
  "Cafe/Coffee Shop": GROCERY,
  Hospitality: GROCERY,
};

const STARTING_BY_KEY = new Map(Object.entries(STARTING_FIT_RULES).map(([industry, rules]) => [industry.toLowerCase(), rules]));

/** The starting rule for an Industry Type ("" for blank). Every Industry Type not listed, and blank, is Auto. */
export function startingFitRule(industry: string, kind: PodKind): FitRule {
  return (STARTING_BY_KEY.get(industry.trim().toLowerCase()) ?? ALL_AUTO)[kind];
}
