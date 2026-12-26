import { GROCERY_TYPES, LEAD_TYPES, type LeadType } from "@/config/lead-finder";
import { STATE_NAME_TO_CODE } from "@/lib/dsd/territory-states";

/** What a report was asked for. Shares are percents, distances miles. A missing key is a filter not used. */
export type LeadFilters = {
  type: LeadType;
  state: string;
  /** County FIPS code. */
  county?: string;
  /** Kept with the filters so a saved report can say which county without a lookup. */
  countyName?: string;
  city?: string;
  /** Within this many miles of a current customer. */
  within?: number;
  /** "covered", "none", or one partner's id from the DSD map. */
  partner?: string;
  partnerName?: string;
  ownership?: "chain" | "independent";
} & Partial<Record<AreaKey, number>>;

export const AREA_FILTERS = [
  { key: "incomeMin", column: "income", side: "min", scale: 1, group: "Median income", label: "At least", unit: "$" },
  { key: "incomeMax", column: "income", side: "max", scale: 1, group: "Median income", label: "At most", unit: "$" },
  { key: "densityMin", column: "density", side: "min", scale: 1, group: "People per sq mi", label: "At least", unit: "" },
  { key: "densityMax", column: "density", side: "max", scale: 1, group: "People per sq mi", label: "At most", unit: "" },
  { key: "age21Min", column: "age_21", side: "min", scale: 10, group: "Age mix, at least", label: "21 to 34", unit: "%" },
  { key: "age35Min", column: "age_35", side: "min", scale: 10, group: "Age mix, at least", label: "35 to 44", unit: "%" },
  { key: "age45Min", column: "age_45", side: "min", scale: 10, group: "Age mix, at least", label: "45 to 64", unit: "%" },
  { key: "age65Min", column: "age_65", side: "min", scale: 10, group: "Age mix, at least", label: "65 and over", unit: "%" },
  { key: "marriedMin", column: "married", side: "min", scale: 10, group: "Married", label: "At least", unit: "%" },
  { key: "marriedMax", column: "married", side: "max", scale: 10, group: "Married", label: "At most", unit: "%" },
  { key: "singleMin", column: "single", side: "min", scale: 10, group: "Never married", label: "At least", unit: "%" },
  { key: "singleMax", column: "single", side: "max", scale: 10, group: "Never married", label: "At most", unit: "%" },
  { key: "jobsMin", column: "jobs", side: "min", scale: 1, group: "Jobs within 1 mile", label: "At least", unit: "" },
  { key: "gymMax", column: "near_gym", side: "max", scale: 100, group: "Within this many miles of a", label: "Gym", unit: "mi" },
  { key: "groceryMax", column: "near_grocery", side: "max", scale: 100, group: "Within this many miles of a", label: "Grocery store", unit: "mi" },
  { key: "yogaMax", column: "near_yoga", side: "max", scale: 100, group: "Within this many miles of a", label: "Yoga studio", unit: "mi" },
  { key: "kavaMax", column: "near_kava", side: "max", scale: 100, group: "Within this many miles of a", label: "Kava bar", unit: "mi" },
  { key: "smokeMax", column: "near_smoke", side: "max", scale: 100, group: "Within this many miles of a", label: "Smoke shop", unit: "mi" },
] as const;

export type AreaKey = (typeof AREA_FILTERS)[number]["key"];

export const LEAD_STATES = Object.entries(STATE_NAME_TO_CODE)
  .map(([name, code]) => ({ code, name: name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()).replace(" Of ", " of ") }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const DISTANCE_CHOICES = [1, 3, 5, 10, 25, 50] as const;

export function areaFiltersFor(type: LeadType | "") {
  return AREA_FILTERS.filter((filter) => filter.key !== "groceryMax" || !(GROCERY_TYPES as readonly string[]).includes(type));
}

/** Checks filters sent by the browser. Anything unknown is dropped; a missing Industry Type or state is an error. */
export function readFilters(input: unknown): LeadFilters | { error: string } {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const type = LEAD_TYPES.find((item) => item === raw.type);
  if (!type) return { error: "Choose an Industry Type." };
  const state = LEAD_STATES.find((item) => item.code === raw.state)?.code;
  if (!state) return { error: "Choose a state." };
  const text = (value: unknown, most: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, most) : "");
  const filters: LeadFilters = { type, state };
  const county = text(raw.county, 5);
  if (/^\d{5}$/.test(county)) filters.county = county;
  const city = text(raw.city, 80);
  if (city) filters.city = city;
  const within = Number(raw.within);
  if (raw.within != null && raw.within !== "" && within > 0 && within <= 500) filters.within = within;
  const partner = text(raw.partner, 80);
  if (partner) filters.partner = partner;
  if (raw.ownership === "chain" || raw.ownership === "independent") filters.ownership = raw.ownership;
  for (const { key } of areaFiltersFor(type)) {
    const value = raw[key];
    const number = Number(value);
    if (value != null && value !== "" && Number.isFinite(number) && number >= 0 && number <= 10_000_000) filters[key] = number;
  }
  return filters;
}

/** One line for the saved reports list: "Liquor Store, Florida, Duval County, within 5 mi of a customer". */
export function describeFilters(filters: LeadFilters): string {
  const parts: string[] = [filters.type, LEAD_STATES.find((item) => item.code === filters.state)?.name ?? filters.state];
  if (filters.county) parts.push(filters.countyName ?? `county ${filters.county}`);
  if (filters.city) parts.push(filters.city);
  if (filters.within) parts.push(`within ${filters.within} mi of a customer`);
  if (filters.partner) parts.push(filters.partner === "none" ? "no DSD partner" : filters.partner === "covered" ? "any DSD partner" : `covered by ${filters.partnerName ?? "one DSD partner"}`);
  if (filters.ownership) parts.push(filters.ownership === "chain" ? "chains only" : "independents only");
  for (const { key, group, label, unit, side } of AREA_FILTERS) {
    const value = filters[key];
    if (value == null) continue;
    const amount = unit === "$" ? `$${value.toLocaleString("en-US")}` : `${value.toLocaleString("en-US")}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}`;
    if (unit === "mi") parts.push(`${label.toLowerCase()} within ${amount}`);
    else if (group.startsWith("Age")) parts.push(`${amount}+ aged ${label.toLowerCase()}`);
    else parts.push(`${group.toLowerCase()} ${side === "min" ? "at least" : "at most"} ${amount}`);
  }
  return parts.join(", ");
}
