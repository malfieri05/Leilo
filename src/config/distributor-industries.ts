/**
 * Industry Types (the custom `industry_type` property) of distributors and sub-distributors. Companies with one of
 * these are not customers: they are left out of the customer count, the average revenue per location, New Customers
 * and POD Gaps. Their sales still count in every revenue total. Compared without case. Add a type here if HubSpot
 * gets a new distributor Industry Type; every company with it is then left out.
 */
export const DISTRIBUTOR_INDUSTRY_TYPES = [
  "Independent Distributor",
  "Mainline Distributor",
  "Regional Distributor",
  "Smoke Shop Cash and Carry/Distributor",
  "Sub-Distributor",
] as const;

const DISTRIBUTOR_INDUSTRY_SET = new Set<string>(DISTRIBUTOR_INDUSTRY_TYPES.map((value) => value.toLowerCase()));

/** True when an Industry Type is a distributor or sub-distributor type. */
export function isDistributorIndustry(industry: string | null | undefined) {
  return DISTRIBUTOR_INDUSTRY_SET.has((industry ?? "").trim().toLowerCase());
}

/** SQL: true when the Industry Type expression is a distributor or sub-distributor type (false when blank). */
export function distributorIndustrySql(expression: string) {
  const list = DISTRIBUTOR_INDUSTRY_TYPES.map((value) => `'${value.toLowerCase().replace(/'/g, "''")}'`).join(", ");
  return `(lower(btrim(COALESCE(${expression}, ''))) IN (${list}))`;
}
