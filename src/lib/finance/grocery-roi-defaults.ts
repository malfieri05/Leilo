import type { GroceryRoiAssumptions } from "@/lib/finance/grocery-roi-model";

/** Default assumptions from the Grocery ROI Parameters template (Nov 2026). */
export const GROCERY_ROI_TEMPLATE_DEFAULTS: GroceryRoiAssumptions = {
  priceToAccount: 2.66,
  keheConnectBiFeeRate: 0.02,
  termDiscountRate: 0.02,
  spoilsAllowanceRate: 0.02,
  cogsPerCan: 1.05,
  fulfillmentCostPerCan: 0.3,
  totalLocations: 9,
  unitsSoldPerWeekPerSku: 4,
  casesPerStorePerFlavorFreeFill: 1,
  totalFacings: 6,
  annualRecurringMarketingSpend: 0,
  merchandisingCost: 0,
  promoSpend: 0,
  totalUpfrontMarketingSpend: 0,
  maximumAvailableMarketingSpend: 1600,
  /** Template uses $43.20/case for free-fill cost (54 cases → $2,332.80). */
  freeFillCostPerCase: 43.2,
};

export const GROCERY_ROI_WEEK_COLUMNS = [1, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52] as const;