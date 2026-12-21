import { dsdPartnerBySlug } from "@/config/dsd-partners";
import { FORMAT_ORDER } from "@/config/sku-pods";
import { CAN_FLAVORS_GROUP, MIX_FLAVORS_GROUP } from "@/lib/directory/sku-pods";
import type {
  AccountChannelRow,
  AccountLocationRow,
  BuysThroughChannel,
  DirectoryStatus,
  MonthlyRevenue,
  SkuRow,
  UpsellItem,
} from "@/lib/directory/types";
import type { LocationRecord, SkuRecord } from "@/lib/metric-records-model";
import { isHubSpotKeheCompany, isHubSpotUnfiCompany } from "@/lib/sources/hubspot-sales-segment";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

/** Shaping for the account page. No database access, so it can be tested alone. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * January through the month of `asOf`, against the prior year. The last month stops on the same day in both years,
 * so the line does not fall to zero for months that have not happened and the two totals match the YTD tile.
 */
export function monthlyPoints(monthly: MonthlyRevenue, asOf: string): TrendPoint[] {
  const last = Number(asOf.slice(5, 7)) - 1;
  return MONTHS.slice(0, last + 1).map((label, index) => ({
    label,
    value: index === last ? monthly.toDate.current : (monthly.current[index] ?? 0),
    priorYearValue: index === last ? monthly.toDate.prior : (monthly.prior[index] ?? 0),
    tooltipLabel: index === last ? `${label} ${monthly.currentYear}, to date` : `${label} ${monthly.currentYear}`,
  }));
}

export type DistributorCompany = { id: string; name: string; hubspotId: string; status: string };

/**
 * The distributor behind a channel. DSD partners match by HubSpot company ID through src/config/dsd-partners.ts.
 * KEHE and UNFI link to their one active company. When HubSpot has several, the link goes to the filtered list.
 */
export function channelDistributor(
  channel: BuysThroughChannel,
  partner: string,
  companies: DistributorCompany[],
): { label: string; href: string | null } | null {
  if (channel === "Direct") return null;
  if (channel === "DSD") {
    const config = partner ? dsdPartnerBySlug(partner) : null;
    if (!config) return { label: partner || "Partner not named on the order", href: null };
    const company = companies.find((entry) => entry.hubspotId === config.companyId);
    return { label: company?.name ?? config.label, href: company ? `/distributors/${company.id}` : null };
  }
  const matches = companies.filter(
    (entry) =>
      entry.status === "active" &&
      (channel === "KEHE" ? isHubSpotKeheCompany(entry.name) : isHubSpotUnfiCompany(entry.name)),
  );
  const names = new Set(matches.map((entry) => entry.name.trim().toLowerCase()));
  if (names.size === 1) return { label: matches[0].name, href: `/distributors/${matches[0].id}` };
  return { label: channel, href: `/distributors?kind=${channel.toLowerCase()}` };
}

export type LocationStatusKey = DirectoryStatus | "none" | "never";

/** Locations per status. Locations that never ordered and have no status count on their own. */
export function locationStatusCounts(locations: AccountLocationRow[]): Record<LocationStatusKey, number> {
  const counts = { key: 0, mature: 0, new: 0, "at-risk": 0, past: 0, none: 0, never: 0 };
  for (const row of locations) counts[row.status ?? (row.hasOrdered ? "none" : "never")] += 1;
  return counts;
}

export type SkuListRow = SkuRow & { state: "carried" | "not-carried" };

/**
 * Flavors, then formats, then other products by product type. In each group, carried items come first, then the
 * suggestions that are not carried (with their last order date when they were bought before). Items that were bought
 * before but are not suggestions (retired packs, extract bought once) are left out. Not an authorized-SKU list.
 */
export function skuList(skus: SkuRow[], suggestions: UpsellItem[]): SkuListRow[] {
  const byKey = new Map(skus.map((row) => [row.sku, row]));
  const carried = skus.filter((row) => row.carried).map((row) => ({ ...row, state: "carried" as const }));
  const gaps = suggestions
    .filter((item) => !byKey.get(item.sku)?.carried)
    .map((item) => {
      const before = byKey.get(item.sku);
      return {
        ...item,
        periodRevenue: before?.periodRevenue ?? 0,
        lastOrdered: before?.lastOrdered ?? null,
        locations: before?.locations ?? 0,
        carried: false,
        carriedLocations: 0,
        state: "not-carried" as const,
      };
    });
  const order = new Map(suggestions.map((item, index) => [item.sku, index]));
  return [...carried, ...gaps].sort((a, b) => compareSkuRows(a, b, order));
}

function groupRank(row: SkuListRow) {
  return row.kind === "flavor" ? 0 : row.kind === "format" ? 1 : 2;
}

/** Flavors in the sheet's order (the suggestion order); formats in FORMAT_ORDER. */
function itemRank(row: SkuListRow, order: Map<string, number>) {
  if (row.kind === "flavor") return order.get(row.sku) ?? order.size;
  if (row.kind === "format") return FORMAT_ORDER.includes(row.name) ? FORMAT_ORDER.indexOf(row.name) : FORMAT_ORDER.length;
  return 0;
}

function groupOrder(group: string) {
  return group === CAN_FLAVORS_GROUP ? 0 : group === MIX_FLAVORS_GROUP ? 1 : 2;
}

function compareSkuRows(a: SkuListRow, b: SkuListRow, order: Map<string, number>) {
  return (
    groupRank(a) - groupRank(b) ||
    groupOrder(a.group) - groupOrder(b.group) ||
    a.group.localeCompare(b.group) ||
    Number(b.state === "carried") - Number(a.state === "carried") ||
    itemRank(a, order) - itemRank(b, order) ||
    a.name.localeCompare(b.name)
  );
}

/** Can or Kava powder (drink-mix) PODs from the carried rows, and how many flavors of that type the list knows. Never added together. */
export function podCount(rows: SkuListRow[], type: "can" | "mix") {
  const group = type === "can" ? CAN_FLAVORS_GROUP : MIX_FLAVORS_GROUP;
  const flavors = rows.filter((row) => row.kind === "flavor" && row.group === group);
  return { carried: flavors.filter((row) => row.state === "carried").length, of: flavors.length };
}

export function locationRecords(locations: AccountLocationRow[]): LocationRecord[] {
  return locations.map((row) => ({
    kind: "location",
    id: row.id,
    name: row.name,
    status: row.status,
    state: row.state ?? "",
    lastOrderDate: row.lastOrder ?? "",
    orders: row.periodOrders,
    revenue: row.periodRevenue,
    skus: row.skusCarried,
    mixPods: row.mixPods,
    extractPods: row.extractPods,
    flakesPods: row.flakesPods,
    cansUnreported: row.cansUnreported,
    hasOrdered: row.hasOrdered,
    hubspotId: row.hubspotId ?? "",
  }));
}

export function skuRecords(rows: SkuListRow[]): SkuRecord[] {
  return rows
    .filter((row) => row.state === "carried")
    .map((row) => ({
      kind: "sku",
      id: row.sku,
      sku: row.sku,
      name: row.name,
      lastOrderDate: row.lastOrdered ?? "",
      locations: row.carriedLocations ?? 0,
      revenue: row.periodRevenue,
    }));
}

/** "Direct", "KEHE", "DSD: Gusto". One tag per channel and partner the account has bought through. */
export function channelTag(row: Pick<AccountChannelRow, "channel" | "partner">) {
  if (row.channel !== "DSD") return row.channel;
  const label = row.partner ? (dsdPartnerBySlug(row.partner)?.label ?? row.partner) : null;
  return label ? `DSD: ${label}` : "DSD";
}

export type LocationSortKey = "name" | "state" | "status" | "lastOrderDate" | "revenue" | "skus" | "mixPods" | "extractPods" | "flakesPods";

const STATUS_ORDER: Record<DirectoryStatus, number> = { key: 0, mature: 1, new: 2, "at-risk": 3, past: 4 };

/** Blank states, statuses, and dates go last in either direction. Ties sort by name. */
export function sortLocationRecords(rows: LocationRecord[], key: LocationSortKey, dir: "asc" | "desc") {
  const sign = dir === "asc" ? 1 : -1;
  const value = (row: LocationRecord): string | number | null => {
    if (key === "status") return row.status ? STATUS_ORDER[row.status] : null;
    if (key === "name") return row.name.toLowerCase();
    return row[key] === "" ? null : row[key];
  };
  return [...rows].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left === null && right !== null) return 1;
    if (right === null && left !== null) return -1;
    if (left !== null && right !== null && left !== right) return (left < right ? -1 : 1) * sign;
    return a.name.localeCompare(b.name);
  });
}
