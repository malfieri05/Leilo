import { nameLikeness, nameWords, streetParts, zip5 } from "@/lib/lead-finder/match";

export type LicenseInfo = { number: string; type: string; name: string; expires: string | null };

type Entry = { license: LicenseInfo; house: string; street: string; zip: string };
type Store = { name: string; address: string | null; city?: string | null; zip: string | null };

/**
 * One state's active licenses, found by a store's address. The exact address is enough on its own. When the license
 * and the listing write the address differently (a ZIP code, a road's name, a house number a few doors off), the names
 * have to agree too.
 */
export class LicenseBook {
  private readonly exact = new Map<string, LicenseInfo>();
  private readonly byZip = new Map<string, Entry[]>();
  private readonly byStreet = new Map<string, Entry[]>();
  readonly size: number;

  constructor(rows: readonly (LicenseInfo & { key: string })[]) {
    this.size = rows.length;
    for (const { key, ...license } of rows) {
      if (!this.exact.has(key)) this.exact.set(key, license);
      const [house, street, zip] = key.split("|");
      const entry = { license, house, street, zip };
      push(this.byZip, zip, entry);
      push(this.byStreet, `${house}|${street}`, entry);
    }
  }

  /** The license at exactly this address. */
  at(store: Pick<Store, "address" | "zip">): LicenseInfo | null {
    const parts = streetParts(store.address);
    const zip = zip5(store.zip);
    return (parts && zip && this.exact.get(`${parts.number}|${parts.street}|${zip}`)) || null;
  }

  /** `claimed` holds license numbers that belong to a store at their exact address, so no other store can take one. */
  find(store: Store, claimed?: ReadonlySet<string>): LicenseInfo | null {
    const own = this.at(store);
    if (own) return own;
    const parts = streetParts(store.address);
    const zip = zip5(store.zip);
    if (!parts || !zip) return null;
    const ignore = new Set((store.city ?? "").toLowerCase().split(/\s+/));
    const words = nameWords(store.name, ignore);
    const free = (entry: Entry) => !claimed?.has(entry.license.number);
    /** Names alike in the words that are the store's own, not "liquor store" or the city. */
    const sameName = (entry: Entry, least: number) =>
      words.length > 0 && nameWords(entry.license.name, ignore).length > 0 && nameLikeness(store.name, entry.license.name, ignore) >= least;
    const alike = (entry: Entry) =>
      nameLikeness(store.name, entry.license.name, ignore) >= 0.6 || nameWords(entry.license.name, ignore).some((word) => word.length > 3 && words.includes(word));
    const door = Number(parts.number);
    return (
      this.byZip.get(zip)?.find((entry) => {
        if (!free(entry)) return false;
        if (entry.house === parts.number) return sameName(entry, 0.75);
        return entry.street === parts.street && Math.abs(Number(entry.house) - door) <= 20 && sameName(entry, 0.6);
      }) ??
      // The first three digits are the mail region, so the same street and number there is the same place.
      this.byStreet.get(`${parts.number}|${parts.street}`)?.find((entry) => free(entry) && entry.zip.slice(0, 3) === zip.slice(0, 3) && alike(entry))
    )?.license ?? null;
  }
}

function push<T>(map: Map<string, T[]>, key: string, item: T) {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}
