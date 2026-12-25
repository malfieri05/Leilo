import type { HubSpotSearchFilter } from "@/lib/sources/hubspot-order-map";
import { normalizeHubSpotOrderName } from "@/lib/sources/hubspot-sales-segment";

/**
 * Two closed sets of Direct orders that have no `#B-` name in HubSpot:
 *
 * - `#FL-1002` to `#FL-1062`: the Shopify store's own numbers before it switched to `#B-` on July 30, 2022.
 * - Airgoods orders that kept Airgoods' own numbers (`A930774`, `S406267`), August to December 2023. Airgoods orders
 *   since then are named `#B-`.
 *
 * Every part of a rule has to match, so a new order can never fall in. The other `#B-` rules then apply unchanged:
 * dates, company, channel, and cancelled or refunded orders counting $0. A new $0 order is not saved
 * (old-order-duplicates.ts).
 */
const WHOLESALE_STORE = "florida-leilo.myshopify.com";

const FL_CREATED = { from: "2022-04-01T00:00:00Z", before: "2022-08-01T00:00:00Z" };
const AIRGOODS_CREATED = { from: "2023-08-01T00:00:00Z", before: "2024-01-01T00:00:00Z" };

export type OldDirectKind = "fl" | "airgoods";

/** HubSpot searches that find them. A little wider than the rule, so keep only rows `oldDirectKind` accepts. */
export const OLD_DIRECT_SEARCHES: Record<OldDirectKind, { label: string; filters: HubSpotSearchFilter[] }> = {
  fl: { label: "old #FL-", filters: [{ propertyName: "hs_order_name", operator: "CONTAINS_TOKEN", value: "#FL-" }] },
  airgoods: {
    label: "old Airgoods",
    filters: [
      { propertyName: "hs_tags", operator: "CONTAINS_TOKEN", value: "airgoods" },
      { propertyName: "hs_external_created_date", operator: "GTE", value: String(Date.parse(AIRGOODS_CREATED.from)) },
      { propertyName: "hs_external_created_date", operator: "LT", value: String(Date.parse(AIRGOODS_CREATED.before)) },
    ],
  },
};

type Properties = Record<string, string | null | undefined>;

export function oldDirectKind(properties: Properties): OldDirectKind | null {
  if ((properties.hs_source_store ?? "").trim().toLowerCase() !== WHOLESALE_STORE) return null;
  const created = createdMs(properties.hs_external_created_date);
  const name = normalizeHubSpotOrderName(properties.hs_order_name);
  if (/^#FL-\d{4}$/.test(name) && within(created, FL_CREATED)) return "fl";
  if (/^[AS]\d{6}$/.test(name) && within(created, AIRGOODS_CREATED) && hasTag(properties.hs_tags, "airgoods")) {
    return "airgoods";
  }
  return null;
}

function hasTag(tags: string | null | undefined, wanted: string) {
  return (tags ?? "").split(/[;,|]/).some((tag) => tag.trim().toLowerCase() === wanted);
}

/** HubSpot sends ISO text or epoch milliseconds. */
function createdMs(value: string | null | undefined) {
  const text = (value ?? "").trim();
  if (!text) return NaN;
  return /^\d{13}$/.test(text) ? Number(text) : Date.parse(text);
}

function within(ms: number, range: { from: string; before: string }) {
  return ms >= Date.parse(range.from) && ms < Date.parse(range.before);
}

const SAME_AMOUNT = 1;
const SAME_DATE_DAYS = 3;

/** An order as the duplicate check sees it. `revenue` is the real amount, also while the order is held at $0. */
export type DuplicateCandidate = {
  externalId: string;
  name: string;
  companyId: string | null;
  revenue: number;
  shipDate: string | null;
};

/**
 * Old orders that look like a sale ARK already has, each with the order it matches:
 *
 * - a `#B-` order of the same company, within $1 and within 3 days. Each `#B-` order can match one old order only.
 * - or an earlier old order of the same company, within $1 and with the same date (`#FL-1061` and `#FL-1056`).
 *
 * The result does not depend on the order of the input. A match only flags: a person chooses what counts.
 */
export function findOldDuplicates(
  oldOrders: readonly DuplicateCandidate[],
  bOrders: readonly DuplicateCandidate[],
  /** Someone chose Keep: a sale of its own, so it takes no #B- order away from the others. */
  kept: ReadonlySet<string> = new Set(),
): Map<string, DuplicateCandidate> {
  const matches = new Map<string, DuplicateCandidate>();
  const used = new Set<string>();
  const earlier: DuplicateCandidate[] = [];
  const candidates = sorted(bOrders);
  for (const order of sorted(oldOrders)) {
    const match = kept.has(order.externalId)
      ? undefined
      : candidates.find((other) => !used.has(other.externalId) && isSameSale(order, other, SAME_DATE_DAYS)) ??
      earlier.find((other) => isSameSale(order, other, 0));
    if (match) {
      matches.set(order.externalId, match);
      used.add(match.externalId);
    }
    earlier.push(order);
  }
  return matches;
}

function sorted(orders: readonly DuplicateCandidate[]) {
  const key = (order: DuplicateCandidate) => `${order.shipDate ?? ""} ${order.name} ${order.externalId}`;
  return [...orders].sort((a, b) => (key(a) < key(b) ? -1 : 1));
}

function isSameSale(order: DuplicateCandidate, other: DuplicateCandidate, days: number) {
  if (!order.companyId || order.companyId !== other.companyId) return false;
  if (!(order.revenue > 0) || !(other.revenue > 0) || !order.shipDate || !other.shipDate) return false;
  if (Math.abs(order.revenue - other.revenue) > SAME_AMOUNT) return false;
  return Math.abs(Date.parse(order.shipDate) - Date.parse(other.shipDate)) / 86_400_000 <= days;
}
