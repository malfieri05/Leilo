import { directoryHref } from "@/lib/directory/links";
import { one, type SearchInput } from "@/lib/directory/params";
import type { DirectoryLevel, DirectoryScope, DistributorMonthly, DistributorRow } from "@/lib/directory/types";
import { isQuarterKey } from "@/lib/sources/sales-overview-model";

/** Shaping for the distributor page. No database access, so it can be tested alone. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type SalesMonth = { label: string; tooltipLabel: string; salesTo: number; salesThrough: number };

/** January through the month of `asOf`, so months that have not happened are not drawn as zero. */
export function salesMonths(monthly: DistributorMonthly, asOf: string): SalesMonth[] {
  const last = Number(asOf.slice(5, 7)) - 1;
  return MONTHS.slice(0, last + 1).map((label, index) => ({
    label,
    tooltipLabel: index === last ? `${label} ${monthly.year}, to date` : `${label} ${monthly.year}`,
    salesTo: monthly.salesTo[index] ?? 0,
    salesThrough: monthly.salesThrough[index] ?? 0,
  }));
}

/** "YTD sales through", named for the period the global filter is on. */
export function salesLabel(scope: Pick<DirectoryScope, "range"> & { periodLabel?: string }, flow: "to" | "through") {
  if (scope.range === "ytd") return `YTD sales ${flow}`;
  if (scope.range === "mtd") return `MTD sales ${flow}`;
  if (scope.range === "qtd") return `QTD sales ${flow}`;
  if (isQuarterKey(scope.range) && scope.periodLabel) return `${scope.periodLabel} sales ${flow}`;
  if (scope.range === "all") return `Sales ${flow} (all time)`;
  return `Sales ${flow} (period)`;
}

/** The /accounts list filtered to this distributor, for the same region and period. */
export function servedListHref(input: SearchInput, keys: string[], level: DirectoryLevel) {
  const scope = {
    region: one(input.region),
    range: one(input.range),
    from: one(input.from),
    to: one(input.to),
    year: one(input.year),
  };
  return directoryHref("/accounts", scope, {
    through: keys.join(","),
    level: level === "locations" ? "locations" : null,
  });
}

/** The DSD coverage map holds active DSD partners only. Everyone else links to the Retailer Map. */
export function fullMapHref(distributor: Pick<DistributorRow, "kind" | "status">) {
  return distributor.kind === "dsd" && distributor.status === "active" ? "/dsd-map" : "/retailer-map";
}
