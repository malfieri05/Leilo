import { nameLikeness, nameWords, streetParts, zip5 } from "@/lib/lead-finder/match";

export type LicenseInfo = { number: string; type: string; name: string; expires: string | null };

type Entry = { license: LicenseInfo; house: string; street: string; zip: string };
type Store = { name: string; address: string | null; city?: string | null; zip: string | null };

/** One license a store could hold. `exact`: at the store's own address. `named`: the names agree. */
export type LicenseCandidate = { license: LicenseInfo; exact: boolean; named: boolean; like: number };

/**
 * A store's license after `assign`. `owner` is false when the store is named on a license another listing of the same
 * name already holds: the same store listed twice.
 */
export type Assigned = { license: LicenseInfo; owner: boolean };

export type Assignment = {
  held: Map<string, Assigned>;
  /** Each license's listings at its own address, whatever their names: whoever holds it, they are one place. */
  atAddress: Map<string, string[]>;
};

/**
 * One state's active licenses, found by a store's address. The exact address is enough on its own. When the license
 * and the listing write the address differently (a ZIP code, a road's name, a house number a few doors off), the names
 * have to agree too. Every license at an address is kept: two stores in one strip mall can share a street number.
 */
export class LicenseBook {
  private readonly exact = new Map<string, LicenseInfo[]>();
  private readonly byZip = new Map<string, Entry[]>();
  private readonly byStreet = new Map<string, Entry[]>();
  readonly size: number;

  constructor(rows: readonly (LicenseInfo & { key: string })[]) {
    this.size = rows.length;
    for (const { key, ...license } of rows) {
      push(this.exact, key, license);
      const [house, street, zip] = key.split("|");
      const entry = { license, house, street, zip };
      push(this.byZip, zip, entry);
      push(this.byStreet, `${house}|${street}`, entry);
    }
  }

  /** Every license this store could hold: those at its address, and those nearby under the same name. */
  candidates(store: Store): LicenseCandidate[] {
    const parts = streetParts(store.address);
    const zip = zip5(store.zip);
    if (!parts || !zip) return [];
    const ignore = new Set((store.city ?? "").toLowerCase().split(/\s+/));
    const words = nameWords(store.name, ignore);
    const like = (entry: { name: string }) => nameLikeness(store.name, entry.name, ignore);
    /** Names alike in the words that are the store's own, not "liquor store" or the city. */
    const sameName = (license: LicenseInfo, least: number) => words.length > 0 && nameWords(license.name, ignore).length > 0 && like(license) >= least;
    const alike = (license: LicenseInfo) => like(license) >= 0.6 || nameWords(license.name, ignore).some((word) => word.length > 3 && words.includes(word));
    const found = new Map<string, LicenseCandidate>();
    const add = (license: LicenseInfo, exact: boolean, named: boolean) => {
      const before = found.get(license.number);
      if (!before || (exact && !before.exact) || (named && !before.named)) {
        found.set(license.number, { license, exact: exact || Boolean(before?.exact), named: named || Boolean(before?.named), like: like(license) });
      }
    };
    for (const license of this.exact.get(`${parts.number}|${parts.street}|${zip}`) ?? []) add(license, true, alike(license) && (words.length > 0 || like(license) >= 0.75));
    const door = Number(parts.number);
    for (const entry of this.byZip.get(zip) ?? []) {
      if (entry.house === parts.number && entry.street === parts.street) continue;
      if (entry.house === parts.number ? sameName(entry.license, 0.75) : entry.street === parts.street && Math.abs(Number(entry.house) - door) <= 20 && sameName(entry.license, 0.6)) {
        add(entry.license, false, true);
      }
    }
    // The first three digits are the mail region, so the same street and number there is the same place.
    for (const entry of this.byStreet.get(`${parts.number}|${parts.street}`) ?? []) {
      if (entry.zip !== zip && entry.zip.slice(0, 3) === zip.slice(0, 3) && alike(entry.license)) add(entry.license, false, true);
    }
    return [...found.values()];
  }

  /** The license that fits this store best, ignoring other stores. */
  find(store: Store): LicenseInfo | null {
    return best(this.candidates(store))?.license ?? null;
  }

  /**
   * Gives each license to the one listing it fits best, in an order that does not depend on the listings' order:
   * 1. Listings named on a license, best fit first. A listing whose named license went to another listing is that
   *    store listed again (not the owner), never the owner of a neighbour's license.
   * 2. Listings named on no license take a free license at their own address. One whose address license is held by a
   *    store of another name gets none: it may be a different store, so the report lists it apart, not as a repeat.
   */
  assign<T extends Store & { id: string }>(stores: readonly T[]): Assignment {
    const all = stores.map((store) => ({ store, candidates: this.candidates(store) }));
    const order = <P extends { store: T; candidate: LicenseCandidate }>(pairs: P[]) =>
      pairs.sort((a, b) => score(b.candidate) - score(a.candidate) || a.store.id.localeCompare(b.store.id) || a.candidate.license.number.localeCompare(b.candidate.license.number));
    const held = new Map<string, Assigned>();
    const owned = new Set<string>();
    const atAddress = new Map<string, string[]>();
    for (const { store, candidates } of all) for (const candidate of candidates) if (candidate.exact) push(atAddress, candidate.license.number, store.id);
    const named = order(all.flatMap(({ store, candidates }) => candidates.filter((candidate) => candidate.named).map((candidate) => ({ store, candidate }))));
    for (const { store, candidate } of named) {
      if (held.has(store.id) || owned.has(candidate.license.number)) continue;
      owned.add(candidate.license.number);
      held.set(store.id, { license: candidate.license, owner: true });
    }
    for (const { store, candidate } of named) if (!held.has(store.id)) held.set(store.id, { license: candidate.license, owner: false });
    const unnamed = order(all.flatMap(({ store, candidates }) => (held.has(store.id) ? [] : candidates.filter((candidate) => candidate.exact).map((candidate) => ({ store, candidate })))));
    for (const { store, candidate } of unnamed) {
      if (held.has(store.id) || owned.has(candidate.license.number)) continue;
      owned.add(candidate.license.number);
      held.set(store.id, { license: candidate.license, owner: true });
    }
    return { held, atAddress };
  }
}

const score = (candidate: LicenseCandidate) => (candidate.named ? 2 : 0) + (candidate.exact ? 1 : 0) + candidate.like / 10;

function best(candidates: readonly LicenseCandidate[]) {
  return candidates.reduce<LicenseCandidate | null>((top, candidate) => (!top || score(candidate) > score(top) ? candidate : top), null);
}

function push<T>(map: Map<string, T[]>, key: string, item: T) {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}
