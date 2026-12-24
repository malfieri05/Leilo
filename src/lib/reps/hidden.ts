import type { BuysThrough } from "@/lib/directory/types";
import type { ReorderRow } from "@/lib/reorder/model";
import type { RepAccount, RepLocation, RepSnapshot } from "@/lib/reps/model";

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
};

/** `buys` is null when the company is outside the region or period on the page. */
export type HiddenRow = HiddenRecord & { buys: BuysThrough | null };

/** A saved hide with the newest paid order day on the location, or anywhere under the account. */
export type SavedHide = HiddenRecord & { newestOrder: string | null };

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

/** Hidden until a paid order dated after the day it was hidden. */
export function isStillHidden(hide: Pick<SavedHide, "hiddenOn" | "newestOrder">) {
  return hide.newestOrder == null || hide.newestOrder <= hide.hiddenOn;
}

export function hiddenTests(hides: readonly Pick<HiddenRecord, "kind" | "id">[]) {
  const locations = new Set(hides.filter((hide) => hide.kind === "location").map((hide) => hide.id));
  const accounts = new Set(hides.filter((hide) => hide.kind === "account").map((hide) => hide.id));
  return {
    location: (row: Pick<RepLocation, "id" | "accountId">) => locations.has(row.id) || accounts.has(row.accountId),
    account: (row: Pick<RepAccount, "id" | "locations">) =>
      accounts.has(row.id) || (row.locations <= 1 && locations.has(row.id)),
  };
}

/** The snapshot and overdue rows split into what this person sees and what they hid. */
export function splitHidden(snapshot: RepSnapshot, overdue: readonly ReorderRow[], hides: readonly Pick<HiddenRecord, "kind" | "id">[]) {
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
