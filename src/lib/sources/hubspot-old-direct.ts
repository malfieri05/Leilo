import { normalizeHubSpotOrderName } from "@/lib/sources/hubspot-sales-segment";
import type { OrderDraft } from "@/lib/sources/types";

/**
 * Two closed sets of Direct orders that have no `#B-` name in HubSpot:
 *
 * - `#FL-1002` to `#FL-1062`: the Shopify store's own numbers before it switched to `#B-` on July 30, 2022.
 * - Airgoods orders that kept Airgoods' own numbers (`A930774`, `S406267`), August to December 2023. Airgoods orders
 *   since then are named `#B-`.
 *
 * Every part of a rule has to match, so a new order can never fall in. The other `#B-` rules then apply unchanged:
 * dates, company, channel, and cancelled or refunded orders counting $0. `planOldDirect` leaves out $0 orders.
 */
const WHOLESALE_STORE = "florida-leilo.myshopify.com";

const FL_CREATED = { from: "2022-04-01T00:00:00Z", before: "2022-08-01T00:00:00Z" };
export const AIRGOODS_CREATED = { from: "2023-08-01T00:00:00Z", before: "2024-01-01T00:00:00Z" };

export type OldDirectKind = "fl" | "airgoods";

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

/** A `#B-` order already in ARK, to compare an old order with. */
export type SavedBOrder = { name: string; companyId: string; revenue: number; shipDate: string };

const SAME_AMOUNT = 1;
const SAME_DATE_DAYS = 3;

export type OldDirectMatch = { order: OrderDraft; match: SavedBOrder };

/**
 * Which old orders to save. A new one needs to be paid, and is left out when it is already in ARK as a `#B-` order:
 * same company, within $1 and within 3 days. Each `#B-` order can account for one old order only.
 * One that is already saved always goes through, so a later change in HubSpot (even to $0) reaches ARK. If it now
 * matches a `#B-` order it is reported, not removed.
 */
export function planOldDirect(
  orders: readonly OrderDraft[],
  bOrders: readonly SavedBOrder[],
  savedIds: ReadonlySet<string>,
) {
  const save: OrderDraft[] = [];
  const added: OrderDraft[] = [];
  const leftOut: OldDirectMatch[] = [];
  const check: OldDirectMatch[] = [];
  const used = new Set<SavedBOrder>();
  for (const order of orders) {
    const saved = savedIds.has(order.externalId);
    if (!saved && !(Number(order.revenue) > 0)) continue;
    const match = bOrders.find((other) => !used.has(other) && isSameSale(order, other));
    if (match) used.add(match);
    if (match) (saved ? check : leftOut).push({ order, match });
    if (match && !saved) continue;
    save.push(order);
    if (!saved) added.push(order);
  }
  return { save, added, leftOut, check };
}

/** Added to the sync message. Empty when nothing matched. */
export function oldDirectNote(leftOut: readonly OldDirectMatch[], check: readonly OldDirectMatch[]) {
  const names = (rows: readonly OldDirectMatch[]) =>
    rows.map(({ order, match }) => `${order.hubspotOrderName} (${match.name})`).join(", ");
  const parts: string[] = [];
  if (leftOut.length) parts.push(`Left out old Direct orders already saved as #B-: ${names(leftOut)}.`);
  if (check.length) parts.push(`Possible double count, already saved, check in HubSpot: ${names(check)}.`);
  return parts.length ? ` ${parts.join(" ")}` : "";
}

function isSameSale(order: OrderDraft, other: SavedBOrder) {
  if (!order.accountExternalId || order.accountExternalId !== other.companyId) return false;
  if (!order.revenue || !order.shipDate) return false;
  if (Math.abs(order.revenue - other.revenue) > SAME_AMOUNT) return false;
  const days = Math.abs(Date.parse(order.shipDate) - Date.parse(other.shipDate)) / 86_400_000;
  return days <= SAME_DATE_DAYS;
}
