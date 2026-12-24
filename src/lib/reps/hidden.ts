import type { BuysThrough } from "@/lib/directory/types";
import type { ReorderRow } from "@/lib/reorder/model";
import { topRows, type RepAccount, type RepLocation, type RepSnapshot } from "@/lib/reps/model";

/**
 * "Remove from my list" on My Accounts. A hide belongs to one signed-in person and only changes their My Accounts
 * lists and tiles. It is applied after the shared snapshots are read, so it never reaches a shared cache or another page.
 *
 * Hiding a location hides that location. Hiding an account hides the account and every location under it. A location
 * that stands alone is its own account, so hiding it hides both.
 */

export type HideKind = "location" | "account";

export const HIDE_KIND_LABELS: Record<HideKind, string> = { location: "Location", account: "Account and its locations" };

export type HiddenRecord = {
  kind: HideKind;
  id: string;
  name: string;
  state: string | null;
  owner: string | null;
  reason: string | null;
  /** The day it was hidden, in Los Angeles. */
  hiddenOn: string;
  /** The account and every company under it now, for an account hide. Keeps it hidden if it later gets a parent. */
  members?: string[];
};

type Hide = Pick<HiddenRecord, "kind" | "id" | "members">;

/** `buys` is null when the company is outside the region or period on the page. */
export type HiddenRow = HiddenRecord & { buys: BuysThrough | null };

/**
 * A saved hide with the newest paid order day on the location, or anywhere under the account, and whether a paid order
 * there was added to ARK after the hide.
 */
export type SavedHide = HiddenRecord & { newestOrder: string | null; addedSince: boolean };

/** "2 locations, 1 account": how many of each kind a hidden list holds, so the count names what it counts. */
export function hiddenCountLabel(hides: readonly Pick<HiddenRecord, "kind">[], format: (value: number) => string = String) {
  const count = (kind: HideKind) => hides.filter((hide) => hide.kind === kind).length;
  const part = (value: number, one: string, many: string) => `${format(value)} ${value === 1 ? one : many}`;
  const locations = count("location");
  const accounts = count("account");
  return [
    locations || !accounts ? part(locations, "location", "locations") : null,
    accounts ? part(accounts, "account", "accounts") : null,
  ]
    .filter(Boolean)
    .join(", ");
}

export const REASON_MAX = 200;

/** Trimmed, one line, at most 200 characters. Null when there is no reason. */
export function cleanReason(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, REASON_MAX).trim() : null;
}

/**
 * Hidden until a paid order dated after the day it was hidden, or until any paid order is added to ARK after it was
 * hidden, whatever its date. KEHE and DSD report sales weeks late, so a new order can carry a date before the hide.
 */
export function isStillHidden(hide: Pick<SavedHide, "hiddenOn" | "newestOrder" | "addedSince">) {
  if (hide.addedSince) return false;
  return hide.newestOrder == null || hide.newestOrder <= hide.hiddenOn;
}

export function hiddenTests(hides: readonly Hide[]) {
  const locations = new Set(hides.filter((hide) => hide.kind === "location").map((hide) => hide.id));
  const members = new Set(hides.flatMap((hide) => (hide.kind === "account" ? (hide.members ?? []) : [])));
  const accounts = new Set(hides.filter((hide) => hide.kind === "account").map((hide) => hide.id));
  return {
    location: (row: Pick<RepLocation, "id" | "accountId">) => locations.has(row.id) || accounts.has(row.accountId) || members.has(row.id),
    account: (row: Pick<RepAccount, "id" | "locations">) =>
      accounts.has(row.id) || (row.locations <= 1 && locations.has(row.id)),
  };
}

/** The snapshot and overdue rows split into what this person sees and what they hid. */
export function splitHidden(snapshot: RepSnapshot, overdue: readonly ReorderRow[], hides: readonly Hide[]) {
  const test = hiddenTests(hides);
  const pick = (hidden: boolean) => ({
    snapshot: {
      ...snapshot,
      locations: snapshot.locations.filter((row) => test.location(row) === hidden),
      accounts: snapshot.accounts.filter((row) => test.account(row) === hidden),
      pods: hidden ? [] : snapshot.pods,
      activities: hidden ? [] : snapshot.activities,
    },
    overdue: overdue.filter((row) => test.location(row) === hidden),
  });
  return { shown: pick(false), hidden: pick(true) };
}

/**
 * Top locations and Top accounts without what this person hid, and how many rows each leaves out. An account keeps its
 * full numbers when only some of its locations are hidden, and leaves only when the account itself is hidden.
 */
export function splitTop(snapshot: RepSnapshot, rep: string | null, hides: readonly Hide[]) {
  const test = hiddenTests(hides);
  const locations = new Set(snapshot.locations.filter(test.location).map((row) => row.id));
  const accounts = new Set(snapshot.accounts.filter(test.account).map((row) => row.id));
  const all = topRows(snapshot, rep);
  const top = {
    locations: all.locations.filter((row) => !locations.has(row.id)),
    accounts: all.accounts.filter((row) => !accounts.has(row.id)),
  };
  return {
    top,
    left: { locations: all.locations.length - top.locations.length, accounts: all.accounts.length - top.accounts.length },
  };
}
