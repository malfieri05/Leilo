import { DSD_PARTNER_CONFIG } from "@/config/dsd-partners";
import { one, type SearchInput } from "@/lib/directory/params";
import type { DirectoryStatus } from "@/lib/directory/types";
import { POD_KIND_LABELS, POD_KINDS, type PodKind } from "@/lib/pods/events";
import { fitRow, fittingKinds, notShownReason, opportunityReason, type FitTable } from "@/lib/product-fit/model";
import { addDays, regionKeys, regionStates, type RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * POD gaps: what a location could carry and does not.
 *
 * - Missing flavors: active can and Kava powder flavors the location never bought, only for a product type it already
 *   buys with a known flavor. A location whose cans all came in as "flavor not reported" shows no missing flavors.
 * - Never ordered: Can, Kava powder, Kava extract or Kava flakes, never bought. Product opportunities are the ones that
 *   fit the location's Industry Type (Product Fit, src/lib/product-fit/); only those count as a gap.
 * - Lost PODs: a can or Kava powder flavor, or Kava extract or Kava flakes, bought before but not in the last 90 days,
 *   the same 90 days the POD counts use.
 *
 * Orders and lines follow the POD rules everywhere else: paid retailer orders, line items mapped through the SKU
 * crosswalk, samples left out. Only flavors that are Active on the crosswalk sheet count, so a retired flavor never
 * shows up. A product type counts as bought from a POD (a flavor, or an extract or flakes line) or from an Active SKU
 * of that product type, such as DSD cans with the flavor not reported. Retired SKUs with no flavors (Luna Sleep) count
 * for nothing.
 */

export type GapKind = PodKind;
export const GAP_KINDS = POD_KINDS;
export const FLAVOR_KINDS = ["can", "powder"] as const;
export type FlavorKind = (typeof FLAVOR_KINDS)[number];

/** Days without an order before a POD counts as lost. The POD counts on every page use the same 90 days. */
export const GAP_RECENT_DAYS = 90;

/** One thing a location bought: a flavor (can or powder), or a product type with no flavor (item ""). */
export type GapItem = { kind: GapKind; item: string; last: string };

export type GapChannel = "Direct" | "DSD" | "KEHE" | "UNFI";
export const GAP_CHANNELS: readonly GapChannel[] = ["Direct", "DSD", "KEHE", "UNFI"];

export type GapLocationInput = {
  id: string;
  name: string;
  accountId: string;
  accountName: string;
  hasParent: boolean;
  owner: string | null;
  industry: string | null;
  state: string | null;
  status: DirectoryStatus | null;
  /** Channels and DSD partners of the last 12 months, or of all time when the location has not ordered in 12 months. */
  channels: GapChannel[];
  partners: string[];
  lastOrder: string | null;
  revenue12m: number;
  items: GapItem[];
};

/** The locations and what they bought, built once per data version. */
export type GapBase = {
  asOf: string;
  /** Active flavors on the crosswalk sheet, in sheet order. */
  flavors: { kind: FlavorKind; flavor: string }[];
  locations: GapLocationInput[];
  /** Newest order loaded for each channel. KEHE and DSD reports arrive days later than Direct orders. */
  loadedThrough: { channel: GapChannel; date: string }[];
};

/** The base plus the Product Fit table for the rules in use. Distributor Industry Types are not in it. */
export type GapSnapshot = GapBase & { fit: FitTable };

export type LostPod = { kind: GapKind; flavor: string | null; last: string };

export type LocationGaps = {
  missing: Record<FlavorKind, string[]>;
  never: GapKind[];
  lost: LostPod[];
  /**
   * Flavors of this type cannot be told: it was bought with no flavor known (DSD "flavor not reported") and either no
   * flavor is known at all, or a no-flavor order came in the last 90 days, which could be any flavor. Such a type
   * lists no missing flavors and no lost flavors.
   */
  flavorsUnknown: FlavorKind[];
  /** Carried now (bought in the last 90 days): flavors by type, and whether each product type is carried. */
  current: { flavors: Record<FlavorKind, string[]>; kinds: GapKind[] };
};

export type GapRow = GapLocationInput &
  LocationGaps & {
    missingCount: number;
    active: boolean;
    /** Never-ordered types that fit the location's Industry Type; every never-ordered type when `allTypes`. */
    opportunities: GapKind[];
  };

export function recentCutoff(asOf: string) {
  return addDays(asOf, -GAP_RECENT_DAYS);
}

/** The location's gaps from what it bought. `asOf` sets the 90-day line. */
export function locationGaps(items: readonly GapItem[], flavors: GapSnapshot["flavors"], asOf: string): LocationGaps {
  const cutoff = recentCutoff(asOf);
  const isRecent = (item: GapItem) => item.last > cutoff && item.last <= asOf;
  const activeFlavors = (kind: FlavorKind) => flavors.filter((entry) => entry.kind === kind).map((entry) => entry.flavor);
  const bought = new Set(items.map((item) => item.kind));
  const known = (kind: FlavorKind) => new Set(items.filter((item) => item.kind === kind && item.item).map((item) => item.item));
  const missing = { can: [] as string[], powder: [] as string[] };
  const flavorsUnknown: FlavorKind[] = [];
  const currentFlavors = { can: [] as string[], powder: [] as string[] };
  for (const kind of FLAVOR_KINDS) {
    const have = known(kind);
    const unreportedNow = items.some((item) => item.kind === kind && !item.item && isRecent(item));
    if (have.size && !unreportedNow) missing[kind] = activeFlavors(kind).filter((flavor) => !have.has(flavor));
    else if (bought.has(kind)) flavorsUnknown.push(kind);
    currentFlavors[kind] = activeFlavors(kind).filter((flavor) =>
      items.some((item) => item.kind === kind && item.item === flavor && isRecent(item)),
    );
  }
  const lost: LostPod[] = [];
  for (const kind of GAP_KINDS) {
    const ofKind = items.filter((item) => item.kind === kind);
    if (!ofKind.length) continue;
    const flavored = ofKind.filter((item) => item.item);
    const unknown = (flavorsUnknown as GapKind[]).includes(kind);
    if (!unknown) for (const item of flavored) if (!isRecent(item)) lost.push({ kind, flavor: item.item, last: item.last });
    // Extract and flakes are one POD each; a type with no known flavor is lost as a whole.
    if (!flavored.length && !ofKind.some(isRecent)) {
      lost.push({ kind, flavor: null, last: ofKind.reduce((max, item) => (item.last > max ? item.last : max), "") });
    }
  }
  lost.sort((a, b) => GAP_KINDS.indexOf(a.kind) - GAP_KINDS.indexOf(b.kind) || (b.last < a.last ? -1 : b.last > a.last ? 1 : 0));
  return {
    missing,
    never: GAP_KINDS.filter((kind) => !bought.has(kind)),
    lost,
    flavorsUnknown,
    current: { flavors: currentFlavors, kinds: GAP_KINDS.filter((kind) => items.some((item) => item.kind === kind && isRecent(item))) },
  };
}

/** Not a past customer: Key, Mature, New or At risk. */
export function isActiveStatus(status: DirectoryStatus | null) {
  return status != null && status !== "past";
}

/** A location's gaps. `allTypes` counts every never-ordered type as an opportunity, whatever the fit. */
export function gapRow(location: GapLocationInput, snapshot: Pick<GapSnapshot, "flavors" | "asOf" | "fit">, allTypes = false): GapRow {
  const gaps = locationGaps(location.items, snapshot.flavors, snapshot.asOf);
  return {
    ...location,
    ...gaps,
    missingCount: gaps.missing.can.length + gaps.missing.powder.length,
    active: isActiveStatus(location.status),
    opportunities: allTypes ? gaps.never : fittingKinds(gaps.never, location.industry, snapshot.fit),
  };
}

export const GAP_TYPES = ["missing", "opportunity", "lost"] as const;
export type GapType = (typeof GAP_TYPES)[number];
export const GAP_TYPE_LABELS: Record<GapType, string> = {
  missing: "Missing flavors",
  opportunity: "Product opportunities",
  lost: "Lost PODs",
};

export function hasGap(row: Pick<GapRow, "missingCount" | "opportunities" | "lost">, type: GapType) {
  if (type === "missing") return row.missingCount > 0;
  if (type === "opportunity") return row.opportunities.length > 0;
  return row.lost.length > 0;
}

/** Every filter key the POD Gaps toolbar writes. Region has its own control and stays. */
export const GAP_FILTER_KEYS = ["q", "channel", "owner", "state", "industry", "partner", "gap", "product", "types", "show"] as const;

/** A never-ordered type and why it is, or is not, a product opportunity for the location's Industry Type. */
export type KindNote = { kind: GapKind; fit: boolean; reason: string };

/** Each never-ordered type with its reason: "38% of Kava Bars carry it", "not a fit for Liquor Store". */
export function neverOrderedNotes(row: Pick<GapRow, "never" | "industry">, fit: FitTable): KindNote[] {
  const peers = fitRow(fit, row.industry);
  return row.never.map((kind) => {
    if (!peers) return { kind, fit: false, reason: "not counted for this Industry Type" };
    const cell = peers.cells[kind];
    return cell.fit
      ? { kind, fit: true, reason: opportunityReason(cell, peers.industry) }
      : { kind, fit: false, reason: notShownReason(cell, peers.industry, fit.settings) };
  });
}

/** "Not shown: Kava extract, Kava flakes, not a fit for Independent Grocery", or null when every type is shown. */
export function notShownLine(notes: readonly KindNote[]): string | null {
  const byReason = new Map<string, GapKind[]>();
  for (const note of notes) if (!note.fit) byReason.set(note.reason, [...(byReason.get(note.reason) ?? []), note.kind]);
  if (!byReason.size) return null;
  return `Not shown: ${[...byReason].map(([reason, kinds]) => `${kinds.map(kindLabel).join(", ")}, ${reason}`).join("; ")}`;
}

/** The row with only the gaps in these product types (all of them when none are picked). */
export function onlyKinds(row: GapRow, kinds: readonly GapKind[]): GapRow {
  if (!kinds.length) return row;
  const missing = { can: kinds.includes("can") ? row.missing.can : [], powder: kinds.includes("powder") ? row.missing.powder : [] };
  return {
    ...row,
    missing,
    missingCount: missing.can.length + missing.powder.length,
    opportunities: row.opportunities.filter((kind) => kinds.includes(kind)),
    lost: row.lost.filter((pod) => kinds.includes(pod.kind)),
  };
}

/** "Gaps in your book" on My Accounts: active locations of one owner (all owners for null) with any gap. */
export function repGapCount(snapshot: GapSnapshot, owner: string | null, region: RegionKey) {
  // The same count as gapView with this owner and region, but only this rep's active locations are worked out.
  const states = regionStates(region);
  let count = 0;
  for (const location of snapshot.locations) {
    if (states && (location.state == null || !states.includes(location.state))) continue;
    if (owner && (location.owner ?? NO_OWNER) !== owner) continue;
    if (!isActiveStatus(location.status)) continue;
    const row = gapRow(location, snapshot);
    if (GAP_TYPES.some((type) => hasGap(row, type))) count += 1;
  }
  return count;
}

export const GAP_SORTS = ["opportunity", "name", "account", "owner", "state", "missing", "never", "lost", "lastOrder", "revenue"] as const;
export type GapSort = (typeof GAP_SORTS)[number];

export type GapFilters = {
  region: RegionKey;
  q: string;
  channel: GapChannel[];
  owner: string;
  state: string;
  industry: string[];
  partner: string[];
  gap: GapType[];
  /** Only gaps in these product types; none picked means all four. */
  product: GapKind[];
  /** "all" lists every never-ordered type as an opportunity, whatever its fit (the view from before Product Fit). */
  types: "fit" | "all";
  /** "active" (the default) leaves out Past customers and locations with no status. */
  show: "active" | "all";
  sort: GapSort;
  dir: "asc" | "desc";
  /** Rows shown: 100, then 100 more each time. */
  limit: number;
};

export const GAP_PAGE = 100;
export const NO_INDUSTRY_LABEL = "Needs a type";
export const NO_OWNER = "Unassigned";

const list = (value: string) =>
  value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

export function parseGapFilters(input: SearchInput): GapFilters {
  const region = one(input.region) as RegionKey;
  const sortRaw = one(input.sort) as GapSort;
  const sort = GAP_SORTS.includes(sortRaw) ? sortRaw : "opportunity";
  const dirRaw = one(input.dir);
  const channels = list(one(input.channel)).map((value) => value.toLowerCase());
  // "never" is the old name of "opportunity", kept so saved links and bookmarks still work.
  const gaps = list(one(input.gap)).map((value) => (value === "never" ? "opportunity" : value));
  const partners = new Set(DSD_PARTNER_CONFIG.map((partner) => partner.slug));
  const limit = Math.floor(Number(one(input.limit)));
  return {
    region: regionKeys.includes(region) ? region : "nationwide",
    q: one(input.q).trim().slice(0, 120),
    channel: GAP_CHANNELS.filter((channel) => channels.includes(channel.toLowerCase())),
    owner: one(input.owner).trim().slice(0, 80),
    state: one(input.state).trim().toUpperCase().slice(0, 2),
    industry: list(one(input.industry)),
    partner: list(one(input.partner)).filter((value) => partners.has(value)),
    gap: GAP_TYPES.filter((type) => gaps.includes(type)),
    product: GAP_KINDS.filter((kind) => list(one(input.product)).includes(kind)),
    types: one(input.types) === "all" ? "all" : "fit",
    show: one(input.show) === "all" ? "all" : "active",
    sort,
    dir: dirRaw === "asc" || dirRaw === "desc" ? dirRaw : naturalDir(sort),
    limit: Number.isFinite(limit) && limit >= GAP_PAGE ? Math.min(limit, 100_000) : GAP_PAGE,
  };
}

const TEXT_SORTS: GapSort[] = ["name", "account", "owner", "state"];

export function naturalDir(sort: GapSort): "asc" | "desc" {
  return TEXT_SORTS.includes(sort) ? "asc" : "desc";
}

/** Active first, then the most 12-month revenue, then the most missing flavors. */
export function opportunityOrder(a: GapRow, b: GapRow) {
  if (a.active !== b.active) return a.active ? -1 : 1;
  if (a.revenue12m !== b.revenue12m) return b.revenue12m - a.revenue12m;
  if (a.missingCount !== b.missingCount) return b.missingCount - a.missingCount;
  return a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1);
}

const SORT_VALUE: Record<Exclude<GapSort, "opportunity">, (row: GapRow) => string | number | null> = {
  name: (row) => row.name.toLowerCase(),
  account: (row) => row.accountName.toLowerCase(),
  owner: (row) => row.owner?.toLowerCase() ?? null,
  state: (row) => row.state,
  missing: (row) => row.missingCount,
  never: (row) => row.opportunities.length,
  lost: (row) => row.lost.length,
  lastOrder: (row) => row.lastOrder,
  revenue: (row) => row.revenue12m,
};

export function sortGaps(rows: readonly GapRow[], sort: GapSort, dir: "asc" | "desc") {
  if (sort === "opportunity") {
    const sorted = [...rows].sort(opportunityOrder);
    return dir === "asc" ? sorted.reverse() : sorted;
  }
  const value = SORT_VALUE[sort];
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x !== y) {
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : 1) * sign;
    }
    return opportunityOrder(a, b);
  });
}

export type FlavorSummaryRow = {
  kind: FlavorKind;
  flavor: string;
  /** Active locations that bought this flavor in the last 90 days. */
  carrying: number;
  /** Active locations carrying the product type now (any flavor of it) but not this flavor. */
  notCarrying: number;
  /** Locations whose last order of this flavor crossed the 90-day line in the last 90 days. */
  lostRecently: number;
};

export type GapView = {
  /** Rows with at least one gap of the chosen types, after every filter, sorted, not cut. */
  rows: GapRow[];
  counts: Record<GapType, number> & { locations: number; past: number };
  flavors: FlavorSummaryRow[];
  options: { owners: string[]; states: string[]; industries: string[]; partners: { id: string; label: string }[] };
};

/** Everything the POD Gaps page shows, from the saved snapshot. */
export function gapView(snapshot: GapSnapshot, filters: GapFilters): GapView {
  const states = regionStates(filters.region);
  const all = snapshot.locations
    .filter((row) => !states || (row.state != null && states.includes(row.state)))
    .map((row) => onlyKinds(gapRow(row, snapshot, filters.types === "all"), filters.product));
  const q = filters.q.toLowerCase();
  const matching = all.filter(
    (row) =>
      (!q || row.name.toLowerCase().includes(q) || row.accountName.toLowerCase().includes(q)) &&
      (!filters.channel.length || row.channels.some((channel) => filters.channel.includes(channel))) &&
      (!filters.owner || (row.owner ?? NO_OWNER) === filters.owner) &&
      (!filters.state || row.state === filters.state) &&
      (!filters.industry.length || filters.industry.includes(row.industry ?? NO_INDUSTRY_LABEL)) &&
      (!filters.partner.length || row.partners.some((partner) => filters.partner.includes(partner))),
  );
  const shown = matching.filter((row) => filters.show === "all" || row.active);
  const types = filters.gap.length ? filters.gap : GAP_TYPES;
  const withGaps = shown.filter((row) => types.some((type) => hasGap(row, type)));
  const distinct = (pick: (row: GapRow) => string | null) =>
    [...new Set(all.map(pick).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
  const partnerSlugs = new Set(all.flatMap((row) => row.partners));
  return {
    rows: sortGaps(withGaps, filters.sort, filters.dir),
    counts: {
      locations: withGaps.length,
      missing: shown.filter((row) => hasGap(row, "missing")).length,
      opportunity: shown.filter((row) => hasGap(row, "opportunity")).length,
      lost: shown.filter((row) => hasGap(row, "lost")).length,
      past: matching.filter((row) => !row.active && types.some((type) => hasGap(row, type))).length,
    },
    flavors: flavorSummary(matching, snapshot),
    options: {
      owners: distinct((row) => row.owner ?? NO_OWNER),
      states: distinct((row) => row.state),
      industries: distinct((row) => row.industry ?? NO_INDUSTRY_LABEL),
      partners: DSD_PARTNER_CONFIG.filter((partner) => partnerSlugs.has(partner.slug)).map((partner) => ({
        id: partner.slug,
        label: partner.label,
      })),
    },
  };
}

/** Per active flavor: active locations carrying it, active locations carrying the type but not it, and recent losses. */
export function flavorSummary(rows: readonly GapRow[], snapshot: Pick<GapSnapshot, "flavors" | "asOf">): FlavorSummaryRow[] {
  const cutoff = recentCutoff(snapshot.asOf);
  const lostFrom = addDays(cutoff, -GAP_RECENT_DAYS);
  const active = rows.filter((row) => row.active);
  return snapshot.flavors.map(({ kind, flavor }) => {
    const carrying = active.filter((row) => row.current.flavors[kind].includes(flavor)).length;
    const typeNow = active.filter((row) => row.current.kinds.includes(kind)).length;
    const lostRecently = rows.filter((row) =>
      row.lost.some((pod) => pod.kind === kind && pod.flavor === flavor && pod.last > lostFrom && pod.last <= cutoff),
    ).length;
    return { kind, flavor, carrying, notCarrying: typeNow - carrying, lostRecently };
  });
}

export type AccountFlavorCoverage = { kind: FlavorKind; flavor: string; stores: number };

export type AccountGaps = {
  /** Locations of the account that ordered in the last 90 days. */
  orderingStores: number;
  /** Per active flavor, ordering stores that bought it in the last 90 days. */
  flavors: AccountFlavorCoverage[];
  /** Ordering stores carrying Kava extract and Kava flakes now. */
  kinds: { kind: GapKind; stores: number }[];
  /** Product types no location of the account ever bought. */
  never: GapKind[];
  /** Locations with each kind of gap. */
  locations: Record<GapType, number>;
  lostPods: number;
  /** Per product type with any opportunity: active locations (not Past customers) where it is one, of all active locations. */
  opportunities: { kind: GapKind; stores: number; of: number }[];
};

/** An account's gaps, rolled up from its locations. */
export function accountGaps(rows: readonly GapRow[], snapshot: Pick<GapSnapshot, "flavors" | "asOf">): AccountGaps {
  const cutoff = recentCutoff(snapshot.asOf);
  const ordering = rows.filter((row) => row.lastOrder != null && row.lastOrder > cutoff && row.lastOrder <= snapshot.asOf);
  const bought = new Set(rows.flatMap((row) => row.items.map((item) => item.kind)));
  return {
    orderingStores: ordering.length,
    flavors: snapshot.flavors.map(({ kind, flavor }) => ({
      kind,
      flavor,
      stores: ordering.filter((row) => row.current.flavors[kind].includes(flavor)).length,
    })),
    kinds: GAP_KINDS.map((kind) => ({ kind, stores: ordering.filter((row) => row.current.kinds.includes(kind)).length })),
    never: GAP_KINDS.filter((kind) => !bought.has(kind)),
    locations: {
      missing: rows.filter((row) => hasGap(row, "missing")).length,
      opportunity: rows.filter((row) => hasGap(row, "opportunity")).length,
      lost: rows.filter((row) => hasGap(row, "lost")).length,
    },
    lostPods: rows.reduce((sum, row) => sum + row.lost.length, 0),
    opportunities: GAP_KINDS.map((kind) => ({
      kind,
      stores: rows.filter((row) => row.active && row.opportunities.includes(kind)).length,
      of: rows.filter((row) => row.active).length,
    })).filter((entry) => entry.stores > 0),
  };
}

export function kindLabel(kind: GapKind) {
  return POD_KIND_LABELS[kind];
}

/** "Tangerine Mango", "Kava extract", "Cans (flavor not reported)". */
export function lostLabel(pod: LostPod) {
  if (pod.flavor) return pod.kind === "powder" ? `${pod.flavor} (Kava powder)` : pod.flavor;
  if (pod.kind === "can") return "Cans (flavor not reported)";
  if (pod.kind === "powder") return "Kava powder (flavor not reported)";
  return POD_KIND_LABELS[pod.kind];
}
