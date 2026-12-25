import { blank, dateOnly, num, round1, str, textArray } from "@/lib/directory/db-access";
import { sortFormats } from "@/lib/directory/sku-pods";
import {
  DIRECTORY_STATUSES,
  type AccountRow,
  type BuysThrough,
  type BuysThroughChannel,
  type DirectoryStatus,
  type LocationRow,
} from "@/lib/directory/types";
import { hubspotCompanyRecordUrl } from "@/lib/hubspot-record-url";
import { locationRunRateFromRow, parentRunRateFromRow } from "@/lib/run-rate";

const CHANNEL_ORDER: { key: string; channel: BuysThroughChannel }[] = [
  { key: "direct", channel: "Direct" },
  { key: "kehe", channel: "KEHE" },
  { key: "unfi", channel: "UNFI" },
  { key: "dsd", channel: "DSD" },
];

/** `keys` come from SQL: direct, kehe, unfi, dsd, and dsd:<partner slug>. */
export function buysThroughFromKeys(keys: unknown): BuysThrough {
  const list = Array.isArray(keys) ? keys.map(str) : [];
  return {
    channels: CHANNEL_ORDER.filter((entry) => list.includes(entry.key)).map((entry) => entry.channel),
    dsdPartners: list.filter((key) => key.startsWith("dsd:")).map((key) => key.slice(4)).sort(),
  };
}

export function statusFromKey(value: unknown): DirectoryStatus | null {
  const key = str(value);
  return (DIRECTORY_STATUSES as readonly string[]).includes(key) ? (key as DirectoryStatus) : null;
}

export function changePct(current: number, prior: number) {
  if (!(prior > 0)) return null;
  return round1(((current - prior) / prior) * 100);
}

export function penetrationPct(ordering: number, total: number) {
  if (!(total > 0)) return null;
  return round1(Math.min(100, (ordering / total) * 100));
}

export function toAccountRow(row: Record<string, unknown>): AccountRow {
  const total = num(row.total_locations);
  const ordering = num(row.ordering_locations);
  const periodRevenue = num(row.period_revenue);
  const priorRevenue = num(row.prior_revenue);
  const hubspotId = blank(row.hubspot_id);
  return {
    id: str(row.id),
    name: str(row.name) || "Unnamed account",
    hubspotId,
    hubspotUrl: hubspotCompanyRecordUrl(hubspotId),
    industryType: blank(row.industry),
    status: statusFromKey(row.status),
    hubspotType: blank(row.hubspot_type),
    buysThrough: buysThroughFromKeys(row.keys),
    states: Array.isArray(row.states) ? row.states.map(str).filter(Boolean) : [],
    owner: blank(row.owner),
    totalLocations: total,
    orderingLocations: ordering,
    penetrationPct: penetrationPct(ordering, total),
    isMultiLocation: total > 1,
    noParentRecord: Boolean(row.no_parent_record),
    lastOrder: dateOnly(row.last_order),
    firstOrder: dateOnly(row.first_order),
    periodRevenue,
    priorRevenue,
    lifetimeRevenue: num(row.lifetime_revenue),
    changePct: changePct(periodRevenue, priorRevenue),
    periodOrders: num(row.period_orders),
    skusCarried: num(row.skus),
    mixPods: num(row.mix_pods),
    extractPods: num(row.extract_pods),
    flakesPods: num(row.flakes_pods),
    cansUnreported: row.cans_unreported === true,
    canPodsOf: num(row.can_pods_of),
    mixPodsOf: num(row.mix_pods_of),
    skuFormats: sortFormats(textArray(row.sku_formats)),
    otherProducts: textArray(row.other_products).sort(),
    runRate: parentRunRateFromRow(row),
  };
}

export function toLocationRow(row: Record<string, unknown>): LocationRow & { hasOrdered: boolean } {
  const periodRevenue = num(row.period_revenue);
  const priorRevenue = num(row.prior_revenue);
  const hubspotId = blank(row.hubspot_id);
  return {
    id: str(row.id),
    name: str(row.name) || "Unnamed location",
    hubspotId,
    hubspotUrl: hubspotCompanyRecordUrl(hubspotId),
    accountId: str(row.account_id),
    accountName: str(row.account_name) || "Unnamed account",
    hasParentAccount: Boolean(row.has_parent_account),
    noParentRecord: Boolean(row.no_parent_record),
    industryType: blank(row.industry),
    status: statusFromKey(row.status),
    hubspotType: blank(row.hubspot_type),
    buysThrough: buysThroughFromKeys(row.keys),
    address: blank(row.address),
    state: blank(row.state),
    owner: blank(row.owner),
    lastOrder: dateOnly(row.last_order),
    firstOrder: dateOnly(row.first_order),
    periodRevenue,
    priorRevenue,
    lifetimeRevenue: num(row.lifetime_revenue),
    changePct: changePct(periodRevenue, priorRevenue),
    periodOrders: num(row.period_orders),
    skusCarried: num(row.skus),
    mixPods: num(row.mix_pods),
    extractPods: num(row.extract_pods),
    flakesPods: num(row.flakes_pods),
    cansUnreported: row.cans_unreported === true,
    canPodsOf: num(row.can_pods_of),
    mixPodsOf: num(row.mix_pods_of),
    skuFormats: sortFormats(textArray(row.sku_formats)),
    otherProducts: textArray(row.other_products).sort(),
    runRate: locationRunRateFromRow(row),
    // Rows from the order scope have ordered; only the "never ordered" child rows carry `has_ordered = false`.
    hasOrdered: row.has_ordered === undefined ? true : Boolean(row.has_ordered),
  };
}
