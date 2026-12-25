import { isListedOnLocator, LOCATOR_LISTED_TYPES } from "@/config/store-locator";
import { DIRECTORY_STATUS_LABELS, type DirectoryStatus } from "@/lib/directory/types";
import type { OrderActivityWindow } from "@/lib/door-order-activity";
import type { StoreLocation } from "@/lib/store-location-types";

/** Retailer Map filters. Everything but the search box lives in the URL. */
export type RetailerMapFilters = {
  /** Any of the five, in the order of CUSTOMER_TYPE_OPTIONS. Empty shows nothing. */
  customerTypes: DirectoryStatus[];
  industry: string;
  ordered: OrderActivityWindow;
  region: string;
};

export const NEEDS_INDUSTRY = "Needs a type";
/** All five, whichever of them the locator lists. */
export const CUSTOMER_TYPE_OPTIONS = (["key", "at-risk", "new", "mature", "past"] as DirectoryStatus[]).map((id) => ({
  id,
  label: DIRECTORY_STATUS_LABELS[id],
}));
export const DEFAULT_RETAILER_FILTERS: RetailerMapFilters = {
  customerTypes: [...LOCATOR_LISTED_TYPES],
  industry: "all",
  ordered: "all",
  region: "all",
};
/** `type=none` in the URL: every customer type switched off. */
const NO_TYPES = "none";

/** Known types only, each once, in the order of the menu. */
export function cleanCustomerTypes(values: readonly string[]) {
  return CUSTOMER_TYPE_OPTIONS.map((option) => option.id).filter((id) => values.includes(id));
}

function parseTypes(text: string) {
  if (text === NO_TYPES) return [];
  const types = cleanCustomerTypes(text.split(","));
  return types.length ? types : [...LOCATOR_LISTED_TYPES];
}

function isDefaultTypes(types: readonly DirectoryStatus[]) {
  return types.length === LOCATOR_LISTED_TYPES.length && types.every(isListedOnLocator);
}

const WINDOWS: OrderActivityWindow[] = ["all", "90", "150", "180"];

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function read(params: Params, key: string) {
  if (params instanceof URLSearchParams) return params.get(key) ?? "";
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function parseRetailerMapFilters(params: Params): RetailerMapFilters {
  const ordered = read(params, "ordered");
  return {
    customerTypes: parseTypes(read(params, "type")),
    industry: read(params, "industry").trim() || "all",
    ordered: WINDOWS.includes(ordered as OrderActivityWindow) ? (ordered as OrderActivityWindow) : "all",
    region: read(params, "region").trim() || "all",
  };
}

/** The query string for these filters, leaving defaults out. Starts with "?" when there is anything. */
export function retailerMapQuery(filters: RetailerMapFilters) {
  const params = new URLSearchParams();
  if (!isDefaultTypes(filters.customerTypes)) params.set("type", filters.customerTypes.join(",") || NO_TYPES);
  if (filters.industry !== "all") params.set("industry", filters.industry);
  if (filters.ordered !== "all") params.set("ordered", filters.ordered);
  if (filters.region !== "all") params.set("region", filters.region);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function industryOf(door: Pick<StoreLocation, "industryType">) {
  return door.industryType?.trim() || NEEDS_INDUSTRY;
}

/** Customer type, industry type and region. Order activity is applied apart (it needs today's date). */
export function filterRetailerDoors<T extends Pick<StoreLocation, "customerType" | "industryType" | "region">>(
  doors: T[],
  filters: Pick<RetailerMapFilters, "customerTypes" | "industry" | "region">,
): T[] {
  return doors.filter((door) => {
    if (!door.customerType || !filters.customerTypes.includes(door.customerType)) return false;
    if (filters.industry !== "all" && industryOf(door) !== filters.industry) return false;
    if (filters.region !== "all" && door.region !== filters.region) return false;
    return true;
  });
}

/** Doors per customer type. Every type is present, also at 0. */
export function countByCustomerType(doors: Pick<StoreLocation, "customerType">[]) {
  const counts = Object.fromEntries(CUSTOMER_TYPE_OPTIONS.map(({ id }) => [id, 0])) as Record<DirectoryStatus, number>;
  for (const door of doors) if (door.customerType) counts[door.customerType] += 1;
  return counts;
}

/** Industry types present on the doors, A to Z, with "Needs a type" last. */
export function industryOptions(doors: Pick<StoreLocation, "industryType">[]) {
  const names = [...new Set(doors.map(industryOf))].filter((name) => name !== NEEDS_INDUSTRY).sort((a, b) => a.localeCompare(b));
  return doors.some((door) => industryOf(door) === NEEDS_INDUSTRY) ? [...names, NEEDS_INDUSTRY] : names;
}
