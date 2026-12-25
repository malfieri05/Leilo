import { DSD_PARTNER_CONFIG } from "@/config/dsd-partners";
import {
  NEW_CUSTOMER_BADGE_DAYS,
  NEW_CUSTOMER_TREND_WEEKS,
  NEW_CUSTOMER_WINDOWS,
  type NewCustomerWindow,
} from "@/config/new-customers";
import { one, type SearchInput } from "@/lib/directory/params";
import { regionKeys, regionStates, type RegionKey } from "@/lib/sources/sales-overview-model";

/**
 * New Customers: locations whose first-ever paid order falls in the window, and existing customers whose first paid
 * order in a different channel falls in the window.
 *
 * Orders are the paid retailer orders every directory page counts, dated the way the rest of the app dates them.
 * Orders of $0 or less never count, so a free sample is never a first order. Everything a location orders through
 * one channel on one day is one order.
 */

export type NcChannel = "Direct" | "KEHE" | "DSD" | "UNFI";
export const NC_CHANNELS: readonly NcChannel[] = ["Direct", "KEHE", "DSD", "UNFI"];

/**
 * Flavors bought of cans and Kava powder, and whether Kava extract or Kava flakes were on the order (1 or 0).
 * `unreported` is 1 when the order had cans whose flavors the report leaves out, such as DSD "Assorted Flavors".
 */
export type Bought = { can: number; powder: number; extract: number; flakes: number; unreported: number };
export const NO_BOUGHT: Bought = { can: 0, powder: 0, extract: 0, flakes: 0, unreported: 0 };

/** Everything one location ordered through one channel on one day. */
export type Visit = {
  date: string;
  channel: NcChannel;
  amount: number;
  /** DSD partner slug of the largest order that day, for DSD. */
  partner: string | null;
  /** Null when the order lines are not loaded (older than the page needs). */
  bought: Bought | null;
};

export type NcLocation = {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  accountId: string;
  accountName: string;
  /** False when the location is its own account. */
  hasParent: boolean;
  owner: string | null;
  industry: string | null;
  /** Every paid visit, oldest first. */
  visits: Visit[];
  /** Average monthly revenue as of the snapshot day (src/lib/run-rate.ts), all channels. */
  runRate?: { monthly: number; tooEarly: boolean } | null;
};

export type NcSnapshot = {
  today: string;
  locations: NcLocation[];
  /** Accounts with a first order, overall or in a channel, in the same 180 days: the first order day in each channel. */
  accounts: { id: string; firsts: { channel: NcChannel; date: string }[] }[];
  /** Newest order loaded for each channel. KEHE and DSD reports arrive days later than Direct orders. */
  loadedThrough: { channel: NcChannel; date: string }[];
};

type Place = Pick<NcLocation, "id" | "name" | "city" | "state" | "accountId" | "accountName" | "hasParent" | "owner" | "industry"> & {
  runRate: NcLocation["runRate"] | null;
};

/** Section 1: a location whose first-ever paid order is in the window. */
export type NewCustomerRow = Place & {
  /** Channel of the first order (the largest one, when it ordered through two channels that day). */
  channel: NcChannel;
  partner: string | null;
  firstDate: string;
  daysAgo: number;
  firstAmount: number;
  bought: Bought | null;
  /** Date of the next order day, or null. */
  secondDate: string | null;
  /** Order days after the first one, and their revenue. */
  ordersSince: number;
  revenueSince: number;
  lastDate: string;
};

/** Section 2: an existing customer whose first paid order in another channel is in the window. */
export type NewChannelRow = Place & {
  /** The channels it ordered through before the window, with the first order date in each. */
  existing: { channel: NcChannel; firstDate: string }[];
  channel: NcChannel;
  /** Any other channel that is also new in the window. */
  alsoNew: NcChannel[];
  partner: string | null;
  firstDate: string;
  daysAgo: number;
  firstAmount: number;
  bought: Bought | null;
  /** The next order day in the new channel, or null. */
  secondDate: string | null;
};

function dayNumber(iso: string) {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
}

export function daysBetween(from: string, to: string) {
  return dayNumber(to) - dayNumber(from);
}

function addDays(iso: string, days: number) {
  return new Date((dayNumber(iso) + days) * 86_400_000).toISOString().slice(0, 10);
}

export function mergeBought(list: readonly (Bought | null)[]): Bought | null {
  const known = list.filter((item): item is Bought => item != null);
  if (!known.length) return null;
  return {
    can: Math.max(...known.map((item) => item.can)),
    powder: Math.max(...known.map((item) => item.powder)),
    extract: Math.max(...known.map((item) => item.extract)),
    flakes: Math.max(...known.map((item) => item.flakes)),
    unreported: Math.max(...known.map((item) => item.unreported)),
  };
}

/** The visits on one day, as one order: the amounts added up, channel and partner from the largest. */
function oneOrder(visits: readonly Visit[]) {
  const largest = [...visits].sort((a, b) => b.amount - a.amount || NC_CHANNELS.indexOf(a.channel) - NC_CHANNELS.indexOf(b.channel))[0];
  return {
    channel: largest.channel,
    partner: largest.channel === "DSD" ? largest.partner : null,
    amount: visits.reduce((sum, visit) => sum + visit.amount, 0),
    // Flavor counts can overlap between two channels on one day, so take the larger of each, not the sum.
    bought: mergeBought(visits.map((visit) => visit.bought)),
  };
}

function place(location: NcLocation): Place {
  const { id, name, city, state, accountId, accountName, hasParent, owner, industry } = location;
  return { id, name, city, state, accountId, accountName, hasParent, owner, industry, runRate: location.runRate ?? null };
}

/** Sorted, distinct order days. */
function orderDays(visits: readonly Visit[]) {
  return [...new Set(visits.map((visit) => visit.date))].sort();
}

/** Days ago is 0 today; a window of 30 days holds 0 through 29. */
export function inWindow(daysAgo: number, days: number) {
  return daysAgo >= 0 && daysAgo < days;
}

export type Classified =
  | { kind: "new"; row: NewCustomerRow }
  | { kind: "channel"; row: NewChannelRow }
  | null;

/** Which section a location belongs to for a window of `days` ending today. A location is never in both. */
export function classifyLocation(location: NcLocation, today: string, days: number): Classified {
  const visits = location.visits.filter((visit) => visit.amount > 0 && visit.date <= today);
  if (!visits.length) return null;
  const days_ = orderDays(visits);
  const firstDate = days_[0];
  const daysAgo = daysBetween(firstDate, today);
  if (inWindow(daysAgo, days)) {
    const { amount: firstAmount, ...first } = oneOrder(visits.filter((visit) => visit.date === firstDate));
    const later = visits.filter((visit) => visit.date > firstDate);
    return {
      kind: "new",
      row: {
        ...place(location),
        ...first,
        firstAmount,
        firstDate,
        daysAgo,
        secondDate: days_[1] ?? null,
        ordersSince: days_.length - 1,
        revenueSince: later.reduce((sum, visit) => sum + visit.amount, 0),
        lastDate: days_[days_.length - 1],
      },
    };
  }
  // The first order is before the window: look for a channel whose first order is inside it.
  const firsts = NC_CHANNELS.flatMap((channel) => {
    const own = visits.filter((visit) => visit.channel === channel);
    return own.length ? [{ channel, firstDate: own[0].date, own }] : [];
  });
  const existing = firsts.filter((entry) => daysBetween(entry.firstDate, today) >= days);
  const fresh = firsts
    .filter((entry) => inWindow(daysBetween(entry.firstDate, today), days))
    .sort((a, b) => (a.firstDate < b.firstDate ? -1 : a.firstDate > b.firstDate ? 1 : NC_CHANNELS.indexOf(a.channel) - NC_CHANNELS.indexOf(b.channel)));
  if (!fresh.length || !existing.length) return null;
  const pick = fresh[0];
  const firstVisits = pick.own.filter((visit) => visit.date === pick.firstDate);
  const ownDays = orderDays(pick.own);
  return {
    kind: "channel",
    row: {
      ...place(location),
      existing: existing.map(({ channel, firstDate: date }) => ({ channel, firstDate: date })),
      channel: pick.channel,
      alsoNew: fresh.slice(1).map((entry) => entry.channel),
      partner: pick.channel === "DSD" ? (firstVisits[0]?.partner ?? null) : null,
      firstDate: pick.firstDate,
      daysAgo: daysBetween(pick.firstDate, today),
      firstAmount: firstVisits.reduce((sum, visit) => sum + visit.amount, 0),
      bought: mergeBought(firstVisits.map((visit) => visit.bought)),
      secondDate: ownDays[1] ?? null,
    },
  };
}

/** Badges for account and location pages: new customer, or new to a channel, for the badge period after the first order. */
export type NcBadge = { kind: "new"; since: string } | { kind: "channel"; channel: NcChannel; since: string };

export function locationBadges(location: NcLocation, today: string): NcBadge[] {
  const found = classifyLocation(location, today, NEW_CUSTOMER_BADGE_DAYS);
  if (!found) return [];
  if (found.kind === "new") return [{ kind: "new", since: found.row.firstDate }];
  const byChannel = new Map<NcChannel, string>();
  for (const visit of location.visits) {
    if (visit.amount > 0 && visit.date <= today && !byChannel.has(visit.channel)) byChannel.set(visit.channel, visit.date);
  }
  return [found.row.channel, ...found.row.alsoNew].map((channel) => ({ kind: "channel" as const, channel, since: byChannel.get(channel)! }));
}

/** The same badges for a whole account, from the first order day in each channel across its locations. */
export function accountBadges(firsts: { channel: NcChannel; date: string }[], today: string): NcBadge[] {
  const visits = firsts.map(({ channel, date }) => ({ date, channel, amount: 1, partner: null, bought: null }));
  return locationBadges({ id: "", name: "", city: null, state: null, accountId: "", accountName: "", hasParent: false, owner: null, industry: null, visits: [...visits].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) }, today);
}

/** Badges for an account page. A chain also counts its locations that are new customers. */
export function accountBadgeView(snapshot: Pick<NcSnapshot, "today" | "locations" | "accounts">, accountId: string, multi: boolean) {
  const entry = snapshot.accounts.find((account) => account.id === accountId);
  return {
    badges: entry ? accountBadges(entry.firsts, snapshot.today) : [],
    newLocations: multi
      ? snapshot.locations.filter(
          (location) => location.accountId === accountId && classifyLocation(location, snapshot.today, NEW_CUSTOMER_BADGE_DAYS)?.kind === "new",
        ).length
      : 0,
  };
}

/** Badges for a location page. */
export function locationBadgeView(snapshot: Pick<NcSnapshot, "today" | "locations">, locationId: string) {
  const location = snapshot.locations.find((entry) => entry.id === locationId);
  return location ? locationBadges(location, snapshot.today) : [];
}

// ---------- Filters and the page view ----------

export const NC_SORTS = [
  "firstDate",
  "name",
  "account",
  "channel",
  "partner",
  "owner",
  "industry",
  "place",
  "firstAmount",
  "reordered",
  "ordersSince",
  "revenueSince",
  "runRate",
  "lastDate",
] as const;
export type NcSort = (typeof NC_SORTS)[number];

export type NcFilters = {
  days: NewCustomerWindow;
  region: RegionKey;
  channel: NcChannel[];
  owner: string;
  state: string;
  industry: string[];
  partner: string[];
  sort: NcSort;
  dir: "asc" | "desc";
};

export const NO_INDUSTRY_LABEL = "Needs a type";
export const NO_OWNER = "Unassigned";

const list = (value: string) =>
  value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

const TEXT_SORTS: NcSort[] = ["name", "account", "channel", "partner", "owner", "industry", "place"];

export function parseNcFilters(input: SearchInput): NcFilters {
  const days = Number(one(input.days));
  const region = one(input.region) as RegionKey;
  const sortRaw = one(input.sort) as NcSort;
  const sort = NC_SORTS.includes(sortRaw) ? sortRaw : "firstDate";
  const dirRaw = one(input.dir);
  const channels = list(one(input.channel)).map((value) => value.toLowerCase());
  const partners = new Set(DSD_PARTNER_CONFIG.map((partner) => partner.slug));
  return {
    days: (NEW_CUSTOMER_WINDOWS as readonly number[]).includes(days) ? (days as NewCustomerWindow) : NEW_CUSTOMER_WINDOWS[0],
    region: regionKeys.includes(region) ? region : "nationwide",
    channel: NC_CHANNELS.filter((channel) => channels.includes(channel.toLowerCase())),
    owner: one(input.owner).trim().slice(0, 80),
    state: one(input.state).trim().toUpperCase().slice(0, 2),
    industry: list(one(input.industry)),
    partner: list(one(input.partner)).filter((value) => partners.has(value)),
    sort,
    dir: dirRaw === "asc" || dirRaw === "desc" ? dirRaw : TEXT_SORTS.includes(sort) ? "asc" : "desc",
  };
}

type Filterable = Pick<NewCustomerRow, "channel" | "partner" | "owner" | "state" | "industry">;

/** Every filter but the window. `skipChannel` leaves the channel filter off, for the per-channel tiles. */
function matches(row: Filterable, filters: NcFilters, skipChannel = false) {
  const states = regionStates(filters.region);
  return (
    (!states || (row.state != null && states.includes(row.state))) &&
    (skipChannel || !filters.channel.length || filters.channel.includes(row.channel)) &&
    (!filters.owner || (row.owner ?? NO_OWNER) === filters.owner) &&
    (!filters.state || row.state === filters.state) &&
    (!filters.industry.length || filters.industry.includes(row.industry ?? NO_INDUSTRY_LABEL)) &&
    (!filters.partner.length || (row.partner != null && filters.partner.includes(row.partner)))
  );
}

export type NewCustomerSummary = {
  count: number;
  /** The same count for the window just before, with the same filters. */
  prior: number;
  firstRevenue: number;
  averageFirst: number | null;
  reordered: number;
  /** Share that has reordered, 0 to 1, or null with none. */
  reorderedShare: number | null;
  byChannel: { channel: NcChannel; count: number; revenue: number }[];
};

export type NewChannelSummary = {
  count: number;
  revenue: number;
  /** "KEHE → Direct" and so on, most first. */
  moves: { from: string; to: NcChannel; count: number; revenue: number }[];
};

export type TrendWeek = { start: string; end: string; counts: Record<NcChannel, number>; total: number };

export type NcView = {
  newCustomers: NewCustomerRow[];
  newChannel: NewChannelRow[];
  summary: NewCustomerSummary;
  channelSummary: NewChannelSummary;
  trend: TrendWeek[];
  options: { owners: string[]; states: string[]; industries: string[]; partners: { id: string; label: string }[] };
};

/** "KEHE + DSD" for the channels a location already ordered through. */
export function fromLabel(existing: NewChannelRow["existing"]) {
  return existing.map((entry) => entry.channel).join(" + ");
}

export function ncView(snapshot: Pick<NcSnapshot, "locations" | "today">, filters: NcFilters): NcView {
  const { today } = snapshot;
  const current = snapshot.locations.map((location) => classifyLocation(location, today, filters.days));
  // The window just before: classify as of the day before this window starts.
  const priorToday = addDays(today, -filters.days);
  const prior = snapshot.locations
    .map((location) => classifyLocation(location, priorToday, filters.days))
    .filter((found) => found?.kind === "new" && matches(found.row, filters)).length;

  const allNew = current.flatMap((found) => (found?.kind === "new" ? [found.row] : []));
  const allChannel = current.flatMap((found) => (found?.kind === "channel" ? [found.row] : []));
  const newCustomers = sortRows(allNew.filter((row) => matches(row, filters)), filters.sort, filters.dir);
  const newChannel = sortRows(allChannel.filter((row) => matches(row, filters)), "firstDate", "desc");

  const firstRevenue = newCustomers.reduce((sum, row) => sum + row.firstAmount, 0);
  const reordered = newCustomers.filter((row) => row.secondDate != null).length;
  const unChanneled = allNew.filter((row) => matches(row, filters, true));
  const moves = new Map<string, NewChannelSummary["moves"][number]>();
  for (const row of newChannel) {
    const from = fromLabel(row.existing);
    const key = `${from}→${row.channel}`;
    const entry = moves.get(key) ?? { from, to: row.channel, count: 0, revenue: 0 };
    entry.count += 1;
    entry.revenue += row.firstAmount;
    moves.set(key, entry);
  }

  // Options come from both lists in the region, before the other filters, so a pick never empties its own menu.
  const states = regionStates(filters.region);
  const pool = [...allNew, ...allChannel].filter((row) => !states || (row.state != null && states.includes(row.state)));
  const distinct = (pick: (row: (typeof pool)[number]) => string | null) =>
    [...new Set(pool.map(pick).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
  const partnerSlugs = new Set(pool.map((row) => row.partner));

  return {
    newCustomers,
    newChannel,
    summary: {
      count: newCustomers.length,
      prior,
      firstRevenue,
      averageFirst: newCustomers.length ? firstRevenue / newCustomers.length : null,
      reordered,
      reorderedShare: newCustomers.length ? reordered / newCustomers.length : null,
      byChannel: NC_CHANNELS.map((channel) => {
        const rows = unChanneled.filter((row) => row.channel === channel);
        return { channel, count: rows.length, revenue: rows.reduce((sum, row) => sum + row.firstAmount, 0) };
      }),
    },
    channelSummary: {
      count: newChannel.length,
      revenue: newChannel.reduce((sum, row) => sum + row.firstAmount, 0),
      moves: [...moves.values()].sort((a, b) => b.count - a.count || a.from.localeCompare(b.from) || a.to.localeCompare(b.to)),
    },
    trend: trendWeeks(snapshot, filters),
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

/** Monday of the week holding `iso`. */
export function weekStart(iso: string) {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, -((day + 6) % 7));
}

/**
 * New customers per week for the trend chart, by the channel of their first order. The last week is the current one,
 * through today. Every filter applies except the window.
 */
export function trendWeeks(snapshot: Pick<NcSnapshot, "locations" | "today">, filters: NcFilters): TrendWeek[] {
  const lastStart = weekStart(snapshot.today);
  const weeks: TrendWeek[] = Array.from({ length: NEW_CUSTOMER_TREND_WEEKS }, (_, index) => {
    const start = addDays(lastStart, (index - NEW_CUSTOMER_TREND_WEEKS + 1) * 7);
    const end = index === NEW_CUSTOMER_TREND_WEEKS - 1 ? snapshot.today : addDays(start, 6);
    return { start, end, counts: { Direct: 0, KEHE: 0, DSD: 0, UNFI: 0 }, total: 0 };
  });
  const span = daysBetween(weeks[0].start, snapshot.today) + 1;
  for (const location of snapshot.locations) {
    const found = classifyLocation(location, snapshot.today, span);
    if (found?.kind !== "new" || !matches(found.row, filters)) continue;
    const week = weeks.find((entry) => found.row.firstDate >= entry.start && found.row.firstDate <= entry.end);
    if (!week) continue;
    week.counts[found.row.channel] += 1;
    week.total += 1;
  }
  return weeks;
}

type SortableRow = Partial<NewCustomerRow> & Pick<NewCustomerRow, "id" | "name" | "accountName" | "channel" | "firstDate" | "firstAmount">;

const SORT_VALUE: Record<NcSort, (row: SortableRow) => string | number | null> = {
  firstDate: (row) => row.firstDate,
  name: (row) => row.name.toLowerCase(),
  account: (row) => row.accountName.toLowerCase(),
  channel: (row) => row.channel,
  partner: (row) => row.partner ?? null,
  owner: (row) => row.owner?.toLowerCase() ?? null,
  industry: (row) => row.industry?.toLowerCase() ?? null,
  place: (row) => (row.state ? `${row.state} ${row.city ?? ""}`.toLowerCase() : null),
  firstAmount: (row) => row.firstAmount,
  reordered: (row) => row.secondDate ?? null,
  ordersSince: (row) => row.ordersSince ?? null,
  revenueSince: (row) => row.revenueSince ?? null,
  runRate: (row) => row.runRate?.monthly ?? null,
  lastDate: (row) => row.lastDate ?? null,
};

/** Blanks last, then name and id so the order never changes between visits. */
export function sortRows<T extends SortableRow>(rows: readonly T[], sort: NcSort, dir: "asc" | "desc"): T[] {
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

/** "Can (3 flavors), Kava powder (1)" for what a first order held. */
export function boughtText(bought: Bought | null) {
  if (!bought) return "Not known";
  const parts: string[] = [];
  if (bought.can) parts.push(`Can (${bought.can} flavor${bought.can === 1 ? "" : "s"}${bought.unreported ? " and unreported flavors" : ""})`);
  else if (bought.unreported) parts.push("Can (flavors not reported)");
  if (bought.powder) parts.push(`Kava powder (${bought.powder} flavor${bought.powder === 1 ? "" : "s"})`);
  if (bought.extract) parts.push("Kava extract");
  if (bought.flakes) parts.push("Kava flakes");
  return parts.length ? parts.join(", ") : "No mapped products";
}

/** Counts for one rep, for My Accounts. Region applies; the window is the default. */
export function repCounts(snapshot: Pick<NcSnapshot, "locations" | "today">, owner: string | null, region: RegionKey) {
  const filters = { ...parseNcFilters({}), region, owner: owner ?? "" };
  const view = ncView(snapshot, filters);
  return { newCustomers: view.summary.count, newChannel: view.channelSummary.count, days: filters.days };
}
