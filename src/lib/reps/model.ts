import { REP_NO_CONTACT_DAYS } from "@/config/sales-reps";
import { one, type SearchInput } from "@/lib/directory/params";
import type { BuysThrough, DirectoryStatus } from "@/lib/directory/types";
import { POD_KINDS, type PodKind } from "@/lib/pods/events";
import { NO_OWNER, isOverdue, type ReorderRow } from "@/lib/reorder/model";

/**
 * My Accounts: a rep's book of business. A location belongs to the HubSpot owner of that location, and an account to
 * the owner of the account, the same as the Accounts page. Revenue follows the location, so the reps add up to the
 * total. Records with no HubSpot owner go to Unassigned.
 */

export type RepLocation = {
  id: string;
  name: string;
  state: string | null;
  accountId: string;
  accountName: string;
  hasParent: boolean;
  owner: string | null;
  status: DirectoryStatus | null;
  firstOrder: string | null;
  lastOrder: string | null;
  revenue: number;
  prior: number;
  /** Channels and DSD partners of the last 12 months, or of all time when it has not ordered in 12 months. */
  buys: BuysThrough;
  /** All paid orders ever. */
  lifetime: number;
  /** Can flavors bought in the 90 days up to `asOf`. */
  canPods: number;
  /** It bought cans in those 90 days, but the report did not name the flavors. */
  cansUnreported: boolean;
  /** Average monthly revenue as of `asOf` (src/lib/run-rate.ts); null with no paid order. */
  runRate: number | null;
  runRateTooEarly: boolean;
};

export type RepAccount = {
  id: string;
  name: string;
  owner: string | null;
  status: DirectoryStatus | null;
  locations: number;
  lastOrder: string | null;
  /** Newest logged note, call, email or meeting on the account or any location under it. */
  lastContact: string | null;
  revenue: number;
  prior: number;
  buys: BuysThrough;
  canPods: number;
  cansUnreported: boolean;
  /** Average of its locations' monthly revenue (src/lib/run-rate.ts). */
  runRate: number | null;
  runRateTooEarly: boolean;
};

export type PodMoves = Record<PodKind, { gained: number; lost: number }>;

export type RepSnapshot = {
  today: string;
  /** The day the lists and statuses are as of: the end of the period, or today. */
  asOf: string;
  locations: RepLocation[];
  accounts: RepAccount[];
  pods: { owner: string | null; kind: PodKind; gained: number; lost: number }[];
  activities: { owner: string | null; count: number }[];
};

export type RepNumbers = {
  owner: string;
  revenue: number;
  prior: number;
  accounts: number;
  locations: number;
  newLocations: number;
  pods: PodMoves;
  overdue: number;
  activities: number;
  noContact: number;
};

export const ALL_REPS = "all";

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** 60 days or more since the last logged contact, or none on record. */
export function needsContact(account: Pick<RepAccount, "lastContact">, today: string) {
  return !account.lastContact || daysBetween(account.lastContact, today) >= REP_NO_CONTACT_DAYS;
}

/** First paid order inside the period. All time has no start, so every location counts. */
export function isNewLocation(location: Pick<RepLocation, "firstOrder">, from: string | null, to: string) {
  return location.firstOrder != null && location.firstOrder <= to && (!from || location.firstOrder >= from);
}

function emptyNumbers(owner: string): RepNumbers {
  return {
    owner,
    revenue: 0,
    prior: 0,
    accounts: 0,
    locations: 0,
    newLocations: 0,
    pods: Object.fromEntries(POD_KINDS.map((kind) => [kind, { gained: 0, lost: 0 }])) as PodMoves,
    overdue: 0,
    activities: 0,
    noContact: 0,
  };
}

/** One row per owner (Unassigned last) and their total. */
export function repTable(snapshot: RepSnapshot, overdue: readonly ReorderRow[], from: string | null) {
  const rows = new Map<string, RepNumbers>();
  const total = emptyNumbers("All reps");
  const add = (owner: string | null, apply: (row: RepNumbers) => void) => {
    const key = owner ?? NO_OWNER;
    if (!rows.has(key)) rows.set(key, emptyNumbers(key));
    apply(rows.get(key)!);
    apply(total);
  };
  for (const location of snapshot.locations) {
    add(location.owner, (row) => {
      row.locations += 1;
      row.revenue += location.revenue;
      row.prior += location.prior;
      if (isNewLocation(location, from, snapshot.asOf)) row.newLocations += 1;
    });
  }
  for (const account of snapshot.accounts) {
    add(account.owner, (row) => {
      row.accounts += 1;
      if (needsContact(account, snapshot.today)) row.noContact += 1;
    });
  }
  for (const item of snapshot.pods) {
    add(item.owner, (row) => {
      row.pods[item.kind].gained += item.gained;
      row.pods[item.kind].lost += item.lost;
    });
  }
  for (const item of overdue) add(item.owner, (row) => (row.overdue += 1));
  for (const item of snapshot.activities) add(item.owner, (row) => (row.activities += item.count));
  const list = [...rows.values()].sort(
    (a, b) =>
      Number(a.owner === NO_OWNER) - Number(b.owner === NO_OWNER) || b.revenue - a.revenue || a.owner.localeCompare(b.owner),
  );
  return { rows: list, total };
}

/** `lifetime` is null when the location is not in the book for this period. */
export type OverdueRow = ReorderRow & { lifetime: number | null };

/** The two lists that can be sorted. Each starts on its own column, highest first. */
export const LIST_SORTS = { overdue: ["times", "atRisk", "lifetime"], risk: ["revenue", "runRate", "lifetime"] } as const;
export type SortableList = keyof typeof LIST_SORTS;
export type ListSort = { sort: string; dir: "asc" | "desc" };

/** URL parameters are per list (`overdueSort`, `riskDir`), because both lists show on one page. */
export function parseListSort(input: SearchInput, list: SortableList): ListSort {
  const [natural] = LIST_SORTS[list];
  const sort = LIST_SORTS[list].find((key) => key === one(input[`${list}Sort`])) ?? natural;
  return { sort, dir: one(input[`${list}Dir`]) === "asc" ? "asc" : "desc" };
}

export type RepLists = {
  overdue: OverdueRow[];
  atRisk: RepLocation[];
  newest: RepLocation[];
  noContact: RepAccount[];
};

const byText = (a: { name: string; id: string }, b: { name: string; id: string }) =>
  a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1);

/** Rows with no value go last either way. */
function byNumber<Row extends { id: string; name: string }>(value: (row: Row) => number | null, { dir }: ListSort) {
  return (a: Row, b: Row) => {
    const [x, y] = [value(a), value(b)];
    if (x == null || y == null) return Number(x == null) - Number(y == null) || byText(a, b);
    return (dir === "asc" ? x - y : y - x) || byText(a, b);
  };
}

/** The lists under a rep's numbers, or everyone's for `null`. */
export function repLists(
  snapshot: RepSnapshot,
  overdue: readonly ReorderRow[],
  rep: string | null,
  sorts: Record<SortableList, ListSort> = { overdue: parseListSort({}, "overdue"), risk: parseListSort({}, "risk") },
): RepLists {
  const lifetime = new Map(snapshot.locations.map((row) => [row.id, row.lifetime]));
  const mine = <Row extends { owner: string | null }>(rows: readonly Row[]) =>
    rows.filter((row) => rep == null || (row.owner ?? NO_OWNER) === rep);
  return {
    overdue: mine(overdue)
      .map((row) => ({ ...row, lifetime: lifetime.get(row.id) ?? null }))
      .sort(byNumber((row) => (sorts.overdue.sort === "lifetime" ? row.lifetime : sorts.overdue.sort === "atRisk" ? row.revenueAtRisk : row.times), sorts.overdue)),
    atRisk: mine(snapshot.locations)
      .filter((row) => row.status === "at-risk")
      .sort(byNumber((row) => (sorts.risk.sort === "lifetime" ? row.lifetime : sorts.risk.sort === "runRate" ? row.runRate : row.revenue), sorts.risk)),
    newest: mine(snapshot.locations)
      .filter((row) => row.firstOrder != null && row.firstOrder <= snapshot.asOf)
      .sort((a, b) => (a.firstOrder === b.firstOrder ? byText(a, b) : a.firstOrder! < b.firstOrder! ? 1 : -1)),
    noContact: mine(snapshot.accounts)
      .filter((row) => needsContact(row, snapshot.today))
      .sort((a, b) => b.revenue - a.revenue || byText(a, b)),
  };
}

/** Overdue rows in the region the page is on. */
export function overdueInRegion(rows: readonly ReorderRow[], states: readonly string[] | null) {
  return rows.filter((row) => isOverdue(row) && (!states || (row.state != null && states.includes(row.state))));
}

/** One row of Top locations or Top accounts. */
export type TopRow = {
  id: string;
  name: string;
  buys: BuysThrough;
  revenue: number;
  prior: number;
  lastOrder: string | null;
  canPods: number;
  cansUnreported: boolean;
};
export const TOP_LISTS = ["locations", "accounts"] as const;
/** Rows shown after each "Show more", up to the last step. The CSV has every row. */
export const TOP_STEPS = [10, 25, 50, 100] as const;
export const TOP_ROWS_MAX = 100;
export type TopListKey = (typeof TOP_LISTS)[number];

/**
 * A rep's locations with revenue in the period, highest first, and the same revenue rolled up to accounts. An account
 * counts only the locations this rep owns, so both lists add up to the rep's revenue. Its channels and Can PODs are
 * the whole account's.
 */
export function topRows(snapshot: RepSnapshot, rep: string | null): Record<TopListKey, TopRow[]> {
  const mine = snapshot.locations.filter((row) => rep == null || (row.owner ?? NO_OWNER) === rep);
  const accounts = new Map(snapshot.accounts.map((row) => [row.id, row]));
  const rolled = new Map<string, TopRow>();
  for (const row of mine) {
    const account = accounts.get(row.accountId);
    const sum = rolled.get(row.accountId) ?? {
      id: row.accountId,
      name: row.accountName,
      buys: account?.buys ?? row.buys,
      revenue: 0,
      prior: 0,
      lastOrder: null,
      canPods: account?.canPods ?? row.canPods,
      cansUnreported: account?.cansUnreported ?? row.cansUnreported,
    };
    sum.revenue += row.revenue;
    sum.prior += row.prior;
    if (row.lastOrder && (!sum.lastOrder || row.lastOrder > sum.lastOrder)) sum.lastOrder = row.lastOrder;
    rolled.set(row.accountId, sum);
  }
  const top = (rows: TopRow[]) => rows.filter((row) => row.revenue > 0).sort((a, b) => b.revenue - a.revenue || byText(a, b));
  return {
    locations: top(
      mine.map(({ id, name, buys, revenue, prior, lastOrder, canPods, cansUnreported }) => ({
        id, name, buys, revenue, prior, lastOrder, canPods, cansUnreported,
      })),
    ),
    accounts: top([...rolled.values()]),
  };
}

export type RepAccess = {
  /** The signed-in person's HubSpot owner name, or null when there is none. */
  me: string | null;
  admin: boolean;
};

export type RepViewer = RepAccess & {
  /** Why there is no personal book, for the note on the page. */
  reason: "no-owner" | "owners-unavailable" | null;
};

/** What the invite list says about a sign-in email. */
export type RepGrant = { admin: boolean; ownerId: string | null };

/** The owner set for this sign-in, else the owner with the same email. Never matched by name. */
export function matchRep(
  email: string,
  owners: readonly { id: string; name: string; email: string | null }[],
  grant: RepGrant,
): RepViewer {
  const address = email.trim().toLowerCase();
  const owner = grant.ownerId
    ? owners.find((entry) => entry.id === grant.ownerId)
    : owners.find((entry) => entry.email === address);
  if (!owner) return { me: null, admin: grant.admin, reason: owners.length ? "no-owner" : "owners-unavailable" };
  return { me: owner.name, admin: grant.admin, reason: null };
}

/**
 * Whose book the page shows. `null` is every rep. Only admins can pick someone else.
 * An admin with no accounts of their own (`ownsAccounts` false) starts on every rep, not on an empty page.
 */
export function resolveRep(access: RepAccess, asked: string, known: readonly string[], ownsAccounts = true): string | null {
  if (!access.admin) return access.me;
  if (asked === ALL_REPS) return null;
  if (known.includes(asked)) return asked;
  return ownsAccounts ? access.me : null;
}

export const REP_LISTS = ["overdue", "risk", "new", "contact"] as const;
/** The person's own hidden records, opened like a list. */
export const HIDDEN_LIST = "hidden" as const;
export type RepListKey = (typeof REP_LISTS)[number] | typeof HIDDEN_LIST;

export function changePct(current: number, prior: number) {
  return prior > 0 ? ((current - prior) / prior) * 100 : null;
}
