import { DIRECTORY_STATUSES, DIRECTORY_STATUS_LABELS, type DirectoryStatus } from "@/lib/directory/types";
import type { OrderActivityWindow } from "@/lib/door-order-activity";
import type { StoreLocation } from "@/lib/store-location-types";

/** Retailer Map filters. Everything but the search box lives in the URL. */
export type RetailerMapFilters = {
  customerType: DirectoryStatus | "all";
  industry: string;
  ordered: OrderActivityWindow;
  region: string;
};

export const NEEDS_INDUSTRY = "Needs a type";
export const DEFAULT_RETAILER_FILTERS: RetailerMapFilters = { customerType: "all", industry: "all", ordered: "all", region: "all" };

export const CUSTOMER_TYPE_OPTIONS = DIRECTORY_STATUSES.map((id) => ({ id, label: DIRECTORY_STATUS_LABELS[id] }));

const WINDOWS: OrderActivityWindow[] = ["all", "90", "150", "180"];

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function read(params: Params, key: string) {
  if (params instanceof URLSearchParams) return params.get(key) ?? "";
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function parseRetailerMapFilters(params: Params): RetailerMapFilters {
  const type = read(params, "type");
  const ordered = read(params, "ordered");
  return {
    customerType: (DIRECTORY_STATUSES as readonly string[]).includes(type) ? (type as DirectoryStatus) : "all",
    industry: read(params, "industry").trim() || "all",
    ordered: WINDOWS.includes(ordered as OrderActivityWindow) ? (ordered as OrderActivityWindow) : "all",
    region: read(params, "region").trim() || "all",
  };
}

/** The query string for these filters, leaving defaults out. Starts with "?" when there is anything. */
export function retailerMapQuery(filters: RetailerMapFilters) {
  const params = new URLSearchParams();
  if (filters.customerType !== "all") params.set("type", filters.customerType);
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
  filters: Pick<RetailerMapFilters, "customerType" | "industry" | "region">,
): T[] {
  return doors.filter((door) => {
    if (filters.customerType !== "all" && door.customerType !== filters.customerType) return false;
    if (filters.industry !== "all" && industryOf(door) !== filters.industry) return false;
    if (filters.region !== "all" && door.region !== filters.region) return false;
    return true;
  });
}

/** Industry types present on the doors, A to Z, with "Needs a type" last. */
export function industryOptions(doors: Pick<StoreLocation, "industryType">[]) {
  const names = [...new Set(doors.map(industryOf))].filter((name) => name !== NEEDS_INDUSTRY).sort((a, b) => a.localeCompare(b));
  return doors.some((door) => industryOf(door) === NEEDS_INDUSTRY) ? [...names, NEEDS_INDUSTRY] : names;
}
