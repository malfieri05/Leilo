/** Global search (Ctrl+K / Cmd+K): result shapes shared by the server search and the header dialog. */

export type SearchKind = "account" | "location" | "distributor" | "sku";

export const SEARCH_GROUP_LABELS: Record<SearchKind, string> = {
  account: "Accounts",
  location: "Locations",
  distributor: "Distributors",
  sku: "SKUs",
};

/** The level each result is, shown on every row. */
export const SEARCH_LEVEL_LABELS: Record<SearchKind, string> = {
  account: "Account",
  location: "Location",
  distributor: "Distributor",
  sku: "Master SKU",
};

export const SEARCH_ORDER: SearchKind[] = ["account", "location", "distributor", "sku"];

/** Results shown per group; "See all" opens the full filtered list. */
export const SEARCH_GROUP_LIMIT = 5;

/** Shortest query that runs a search. */
export const SEARCH_MIN_LENGTH = 2;

export type SearchHit = {
  kind: SearchKind;
  id: string;
  title: string;
  href: string;
  /** Short facts under the title, e.g. industry type, place, status. */
  detail: string[];
  /** Can, Kava powder, Kava extract and Kava flakes PODs, never added together. Empty when they do not apply. */
  pods: string[];
};

export type SearchGroup = {
  kind: SearchKind;
  label: string;
  /** Every match, not just the ones shown. */
  total: number;
  hits: SearchHit[];
  /** The full list filtered to this query. */
  moreHref: string;
};

export type SearchResult =
  | { ok: true; query: string; groups: SearchGroup[] }
  | { ok: false; query: string; message: string };

/** Lower is better: exact name, then names starting with the query, then a word starting with it, then the rest. */
export function matchRank(name: string, query: string) {
  const text = name.trim().toLowerCase();
  const needle = query.trim().toLowerCase();
  if (!needle) return 3;
  if (text === needle) return 0;
  if (text.startsWith(needle)) return 1;
  if (text.split(/[^a-z0-9]+/).some((word) => word.startsWith(needle))) return 2;
  return 3;
}

/** Keeps the loader's order within each rank. */
export function rankByName<T extends { title: string }>(hits: T[], query: string) {
  return hits
    .map((hit, index) => ({ hit, index, rank: matchRank(hit.title, query) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.hit);
}
