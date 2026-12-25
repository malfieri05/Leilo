import { DSD_PARTNER_CONFIG } from "@/config/dsd-partners";
import { REORDER_MIN_ORDERS, REORDER_OVERDUE_TIMES, REORDER_PAST_DAYS } from "@/config/reorder";
import { PAGE_SIZES, one, type SearchInput } from "@/lib/directory/params";
import { regionKeys, regionStates, type RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * Reorder Radar: which locations are late for their usual reorder.
 *
 * Orders are the paid retailer orders every directory page counts. All orders a location places on one day count as
 * one order, and credits (negative amounts) are left out, so neither one creates a false gap. The typical gap is the
 * median number of days between orders.
 */

export type ReorderChannel = "Direct" | "DSD" | "KEHE" | "UNFI";
export const REORDER_CHANNELS: readonly ReorderChannel[] = ["Direct", "DSD", "KEHE", "UNFI"];

/** One scored location, overdue or not. */
export type ReorderRow = {
  id: string;
  name: string;
  state: string | null;
  accountId: string;
  accountName: string;
  /** False when the location is its own account. */
  hasParent: boolean;
  /** Channel of the last order. */
  channel: ReorderChannel;
  /** DSD partner slug of the last order, when it came through DSD. */
  partner: string | null;
  owner: string | null;
  industry: string | null;
  /** Days with a paid order. */
  orders: number;
  gapDays: number;
  daysSince: number;
  /** Days since the last order divided by the typical gap. */
  times: number;
  lastOrder: string;
  lastAmount: number;
  averageOrder: number;
  /** The location's average monthly revenue (src/lib/run-rate.ts): what a month without it costs. */
  revenueAtRisk: number | null;
  /** Under 60 days since the first paid order: shown, not averaged. */
  runRateTooEarly: boolean;
};

export type ReorderSnapshot = {
  today: string;
  rows: ReorderRow[];
  /** Locations with a paid order but too few to score. */
  unscored: number;
  /** Newest order loaded for each channel. KEHE and DSD reports arrive days later than Direct orders. */
  loadedThrough: { channel: ReorderChannel; date: string }[];
};

/** Middle value, or the average of the middle two. Null when there are none. */
export function median(values: readonly number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function dayNumber(iso: string) {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
}

/** The typical gap and how late a location is, from the days it ordered on. Null with too few order days to score. */
export function reorderScore(orderDays: readonly string[], today: string) {
  const days = [...new Set(orderDays)].map(dayNumber).sort((a, b) => a - b);
  if (days.length < REORDER_MIN_ORDERS) return null;
  const gapDays = median(days.slice(1).map((day, index) => day - days[index]))!;
  const daysSince = Math.max(0, dayNumber(today) - days[days.length - 1]);
  return { gapDays, daysSince, times: daysSince / gapDays };
}

export function isOverdue(row: Pick<ReorderRow, "gapDays" | "daysSince">) {
  return row.daysSince > row.gapDays * REORDER_OVERDUE_TIMES;
}

/** 180 days or more without an order: a Past customer by the status rules. */
export function isPast(row: Pick<ReorderRow, "daysSince">) {
  return row.daysSince >= REORDER_PAST_DAYS;
}

export const REORDER_SORTS = [
  "times",
  "name",
  "account",
  "channel",
  "partner",
  "owner",
  "industry",
  "state",
  "gap",
  "since",
  "lastOrder",
  "lastAmount",
  "average",
  "atRisk",
] as const;
export type ReorderSort = (typeof REORDER_SORTS)[number];

export type ReorderFilters = {
  region: RegionKey;
  q: string;
  channel: ReorderChannel[];
  owner: string;
  state: string;
  industry: string[];
  partner: string[];
  /** "recent" (the default) leaves out Past customers, "past" shows only them, "all" shows both. */
  age: "recent" | "past" | "all";
  sort: ReorderSort;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
};

export const NO_INDUSTRY_LABEL = "Needs a type";
/** Filter value for rows with no HubSpot owner. */
export const NO_OWNER = "Unassigned";

const list = (value: string) =>
  value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

export function parseReorderFilters(input: SearchInput): ReorderFilters {
  const region = one(input.region) as RegionKey;
  const sortRaw = one(input.sort) as ReorderSort;
  const sort = REORDER_SORTS.includes(sortRaw) ? sortRaw : "times";
  const dirRaw = one(input.dir);
  const size = Number(one(input.size));
  const page = Math.floor(Number(one(input.page)));
  const channels = list(one(input.channel)).map((value) => value.toLowerCase());
  const age = one(input.age);
  const partners = new Set(DSD_PARTNER_CONFIG.map((partner) => partner.slug));
  return {
    region: regionKeys.includes(region) ? region : "nationwide",
    q: one(input.q).trim().slice(0, 120),
    channel: REORDER_CHANNELS.filter((channel) => channels.includes(channel.toLowerCase())),
    owner: one(input.owner).trim().slice(0, 80),
    state: one(input.state).trim().toUpperCase().slice(0, 2),
    industry: list(one(input.industry)),
    partner: list(one(input.partner)).filter((value) => partners.has(value)),
    age: age === "all" || age === "past" ? age : "recent",
    sort,
    dir: dirRaw === "asc" || dirRaw === "desc" ? dirRaw : naturalDir(sort),
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : 50,
  };
}

const TEXT_SORTS: ReorderSort[] = ["name", "account", "channel", "partner", "owner", "industry", "state"];

export function naturalDir(sort: ReorderSort): "asc" | "desc" {
  return TEXT_SORTS.includes(sort) ? "asc" : "desc";
}

export type ReorderSummary = { locations: number; atRisk: number };

export type ReorderView = {
  /** Overdue rows after every filter, sorted, not paged. */
  rows: ReorderRow[];
  total: ReorderSummary;
  /** Per channel, after every filter except Channel, so the tiles can switch between channels. */
  byChannel: { channel: ReorderChannel; summary: ReorderSummary }[];
  /** Overdue locations on each side of the Past cutoff, after every filter except age. */
  counts: { current: number; past: number };
  options: { owners: string[]; states: string[]; industries: string[]; partners: { id: string; label: string }[] };
};

export function summarizeReorder(rows: readonly ReorderRow[]): ReorderSummary {
  // Too-early rates (first order under 60 days ago) are shown on their rows but left out of the sum.
  return {
    locations: rows.length,
    atRisk: rows.reduce((sum, row) => sum + (row.runRateTooEarly ? 0 : (row.revenueAtRisk ?? 0)), 0),
  };
}

/** Everything the Reorder Radar tab shows, from the saved snapshot. */
export function reorderView(snapshot: Pick<ReorderSnapshot, "rows">, filters: ReorderFilters): ReorderView {
  const states = regionStates(filters.region);
  const inRegion = snapshot.rows.filter(
    (row) => isOverdue(row) && (!states || (row.state != null && states.includes(row.state))),
  );
  const q = filters.q.toLowerCase();
  const anyAge = inRegion.filter(
    (row) =>
      (!q || row.name.toLowerCase().includes(q) || row.accountName.toLowerCase().includes(q)) &&
      (!filters.owner || (row.owner ?? NO_OWNER) === filters.owner) &&
      (!filters.state || row.state === filters.state) &&
      (!filters.industry.length || filters.industry.includes(row.industry ?? NO_INDUSTRY_LABEL)) &&
      (!filters.partner.length || (row.partner != null && filters.partner.includes(row.partner))),
  );
  const inChannel = (row: ReorderRow) => !filters.channel.length || filters.channel.includes(row.channel);
  const beforeChannel = anyAge.filter((row) => filters.age === "all" || isPast(row) === (filters.age === "past"));
  const rows = beforeChannel.filter(inChannel);
  const counted = anyAge.filter(inChannel);
  const past = counted.filter(isPast).length;
  const distinct = (pick: (row: ReorderRow) => string | null) =>
    [...new Set(inRegion.map(pick).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
  const partnerSlugs = new Set(inRegion.map((row) => row.partner));
  return {
    rows: sortReorder(rows, filters.sort, filters.dir),
    total: summarizeReorder(rows),
    byChannel: REORDER_CHANNELS.map((channel) => ({
      channel,
      summary: summarizeReorder(beforeChannel.filter((row) => row.channel === channel)),
    })),
    counts: { current: counted.length - past, past },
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

const SORT_VALUE: Record<ReorderSort, (row: ReorderRow) => string | number | null> = {
  times: (row) => row.times,
  name: (row) => row.name.toLowerCase(),
  account: (row) => row.accountName.toLowerCase(),
  channel: (row) => row.channel,
  partner: (row) => row.partner,
  owner: (row) => row.owner?.toLowerCase() ?? null,
  industry: (row) => row.industry?.toLowerCase() ?? null,
  state: (row) => row.state,
  gap: (row) => row.gapDays,
  since: (row) => row.daysSince,
  lastOrder: (row) => row.lastOrder,
  lastAmount: (row) => row.lastAmount,
  average: (row) => row.averageOrder,
  atRisk: (row) => row.revenueAtRisk,
};

/** Blanks last, then name and id so the order never changes between visits. */
export function sortReorder(rows: readonly ReorderRow[], sort: ReorderSort, dir: "asc" | "desc") {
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
    return a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1);
  });
}

/** Overdue locations of one account, most overdue first. */
export function overdueForAccount(snapshot: Pick<ReorderSnapshot, "rows">, accountId: string) {
  return sortReorder(
    snapshot.rows.filter((row) => row.accountId === accountId && isOverdue(row)),
    "times",
    "desc",
  );
}

/** Location ids and account ids with an overdue location, for the Accounts and Locations lists. */
export function overdueIds(snapshot: Pick<ReorderSnapshot, "rows">) {
  const overdue = snapshot.rows.filter(isOverdue);
  return { locations: overdue.map((row) => row.id), accounts: [...new Set(overdue.map((row) => row.accountId))] };
}

/** "9 days", "10.5 days". */
export function gapText(days: number) {
  return `${Number.isInteger(days) ? days : days.toFixed(1)} day${days === 1 ? "" : "s"}`;
}

export function timesText(times: number) {
  return `${times.toFixed(1)}x`;
}
