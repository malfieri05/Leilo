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

  find(store: Store): LicenseInfo | null {
    const parts = streetParts(store.address);
    const zip = zip5(store.zip);
    if (!parts) return null;
    const own = zip ? this.exact.get(`${parts.number}|${parts.street}|${zip}`) : null;
    if (own) return own;
    const ignore = new Set((store.city ?? "").toLowerCase().split(/\s+/));
    const alike = (entry: Entry) => {
      const like = nameLikeness(store.name, entry.license.name, ignore);
      const words = nameWords(store.name, ignore).filter((word) => word.length > 3);
      return like >= 0.6 || nameWords(entry.license.name, ignore).some((word) => words.includes(word));
    };
    const door = Number(parts.number);
    return (
      (zip ? this.byZip.get(zip) : undefined)?.find((entry) => {
        if (entry.house === parts.number) return alike(entry);
        return entry.street === parts.street && Math.abs(Number(entry.house) - door) <= 20 && alike(entry);
      }) ??
      // The first three digits are the mail region, so the same street and number there is the same place.
      this.byStreet.get(`${parts.number}|${parts.street}`)?.find((entry) => zip != null && entry.zip.slice(0, 3) === zip.slice(0, 3) && alike(entry))
    )?.license ?? null;
  }
}

function push<T>(map: Map<string, T[]>, key: string, item: T) {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}
