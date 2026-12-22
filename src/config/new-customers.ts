/** New Customers page settings. Change them here, not in the code. */

/** The windows the page can show, in days. The first one is the default. */
export const NEW_CUSTOMER_WINDOWS = [30, 60, 90] as const;
export type NewCustomerWindow = (typeof NEW_CUSTOMER_WINDOWS)[number];

/** Account and location pages show a "New customer" or "New to [channel]" badge for this many days. */
export const NEW_CUSTOMER_BADGE_DAYS = 90;

/** Weeks in the trend chart, the current week included. */
export const NEW_CUSTOMER_TREND_WEEKS = 13;

/**
 * Industry Types left out of the page everywhere: distributors and sub-distributors are not customers here.
 * Compared without case. Companies named or listed as distributors elsewhere in the app are left out too.
 */
export const NEW_CUSTOMER_EXCLUDED_INDUSTRIES = [
  "Independent Distributor",
  "Mainline Distributor",
  "Regional Distributor",
  "Smoke Shop Cash and Carry/Distributor",
  "Sub-Distributor",
] as const;
