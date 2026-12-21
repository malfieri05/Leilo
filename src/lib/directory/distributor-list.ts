import { velocityOf } from "@/lib/pods/velocity-model";
import type { ParsedTerritory } from "@/lib/dsd/territory-states";
import {
  DISTRIBUTOR_KIND_LABELS,
  DISTRIBUTOR_STATUSES,
  type DirectoryScope,
  type DistributorFilters,
  type DistributorKind,
  type DistributorListPage,
  type DistributorRow,
  type DistributorStatus,
} from "@/lib/directory/types";

/** Filtering, tile counts, sorting, and paging for /distributors. No database access, so it can be tested alone. */

export const STATUS_RANK: Record<DistributorStatus, number> = { active: 0, past: 1, prospect: 2 };

/** The Past distributors tile is on: past is the only status showing. */
export function isPastOnly(statuses: readonly DistributorStatus[]) {
  return statuses.length === 1 && statuses[0] === "past";
}

/** Status the type tiles count. Under the Past tile they go back to Active, which is where clicking one leads. */
export function tileStatuses(statuses: readonly DistributorStatus[]): DistributorStatus[] {
  return isPastOnly(statuses) ? ["active"] : [...statuses];
}

/** Year-over-year change in sales through. Null without sales-through data or a prior period. */
export function throughChangePct(row: Pick<DistributorRow, "hasThroughData" | "salesThrough" | "priorSalesThrough">) {
  if (!row.hasThroughData || row.priorSalesThrough <= 0) return null;
  return ((row.salesThrough - row.priorSalesThrough) / row.priorSalesThrough) * 100;
}

/**
 * States a territory touches: whole states, plus the state of each named county and metro.
 * Falls back to the distributor's own state when the territory names none.
 */
export function territoryStates(parsed: ParsedTerritory, homeState: string | null): string[] {
  const states = new Set(parsed.states);
  for (const county of parsed.counties) if (county.state) states.add(county.state);
  for (const metro of parsed.metros) {
    const code = metro.hint.match(/, ([A-Z]{2})$/)?.[1];
    if (code) states.add(code);
  }
  if (!states.size && homeState) states.add(homeState);
  return [...states].sort();
}

export function pageDistributors(
  all: DistributorRow[],
  scope: DirectoryScope,
  filters: DistributorFilters,
): DistributorListPage {
  const term = filters.q.toLowerCase();
  const base = all.filter(
    (row) =>
      (!term || row.name.toLowerCase().includes(term) || (row.territory ?? "").toLowerCase().includes(term)) &&
      (!filters.state || row.states.includes(filters.state)) &&
      (!filters.owner || row.owner === filters.owner),
  );

  const counted = tileStatuses(filters.status);
  const tileCounts: DistributorListPage["tileCounts"] = { all: 0, dsd: 0, kehe: 0, unfi: 0, other: 0, past: 0 };
  for (const row of base) {
    if (row.status === "past") tileCounts.past += 1;
    if (!counted.includes(row.status)) continue;
    tileCounts.all += 1;
    tileCounts[row.kind] += 1;
  }

  const universe: Record<DistributorStatus, number> = { active: 0, past: 0, prospect: 0 };
  for (const row of all) universe[row.status] += 1;

  const kept = base.filter(
    (row) => filters.status.includes(row.status) && (!filters.kind.length || filters.kind.includes(row.kind)),
  );
  const sorted = kept.sort(distributorComparator(filters));
  // A shared link can point past the last page once the data changes. Land on the last page instead of an empty one.
  const page = Math.min(filters.page, Math.max(1, Math.ceil(sorted.length / filters.pageSize)));
  const start = (page - 1) * filters.pageSize;
  return {
    rows: sorted.slice(start, start + filters.pageSize),
    total: sorted.length,
    page,
    pageSize: filters.pageSize,
    tileCounts,
    universe,
    scope,
    filters,
    ownerOptions: [...new Set(all.map((row) => row.owner).filter((v): v is string => Boolean(v)))].sort(),
    stateOptions: [...new Set(all.flatMap((row) => row.states))].sort(),
  };
}

/** Rows with no value for the sorted column go last in either direction. Ties sort by name. */
export function distributorComparator(filters: Pick<DistributorFilters, "sort" | "dir">) {
  const sign = filters.dir === "asc" ? 1 : -1;
  const value = (row: DistributorRow): string | number | null => {
    switch (filters.sort) {
      case "name":
        return row.name.toLowerCase();
      case "kind":
        return DISTRIBUTOR_KIND_LABELS[row.kind];
      case "status":
        return STATUS_RANK[row.status];
      case "territory":
        return row.territory?.toLowerCase() ?? null;
      case "accounts":
        return row.hasThroughData ? row.accountsServed : null;
      case "locations":
        return row.hasThroughData ? row.locationsServed : null;
      case "salesTo":
        return row.salesTo;
      case "change":
        return throughChangePct(row);
      case "skus":
        return row.skusCarried;
      case "mixPods":
        return row.mixPods;
      case "extractPods":
        return row.extractPods;
      case "flakesPods":
        return row.flakesPods;
      case "canVelocity":
        return row.velocity ? velocityOf(row.velocity.can, "dollars") : null;
      case "powderVelocity":
        return row.velocity ? velocityOf(row.velocity.powder, "dollars") : null;
      case "fillRate":
        return row.fillRatePct;
      case "firstOrder":
        return row.firstOrderDate;
      case "lastOrder":
        return row.lastOrder;
      default:
        return row.hasThroughData ? row.salesThrough : null;
    }
  };
  return (a: DistributorRow, b: DistributorRow) => {
    const left = value(a);
    const right = value(b);
    if (left === null && right !== null) return 1;
    if (right === null && left !== null) return -1;
    if (left !== null && right !== null && left !== right) return (left < right ? -1 : 1) * sign;
    return a.name.localeCompare(b.name);
  };
}

/** "active", "active and past", or "" when every status is showing. */
export function statusWords(statuses: readonly DistributorStatus[]) {
  if (statuses.length === DISTRIBUTOR_STATUSES.length) return "";
  return DISTRIBUTOR_STATUSES.filter((status) => statuses.includes(status)).join(" and ");
}

export type DistributorTile = DistributorKind | "all" | "past";
