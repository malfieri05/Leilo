/** Pure helpers for comparing stores: distance, addresses and names. Used by the report and the store data load. */

export type Point = { lat: number; lng: number };

const RAD = Math.PI / 180;

export function milesBetween(a: Point, b: Point) {
  const x =
    Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Points in square cells, so nearby ones are found without comparing every pair. */
export class PointGrid<T extends Point> {
  private readonly cells = new Map<string, T[]>();
  readonly count: number;

  constructor(points: readonly T[], private readonly size = 0.1) {
    this.count = points.length;
    for (const point of points) {
      const key = `${Math.floor(point.lat / size)},${Math.floor(point.lng / size)}`;
      const cell = this.cells.get(key);
      if (cell) cell.push(point);
      else this.cells.set(key, [point]);
    }
  }

  within(at: Point, miles: number): { miles: number; item: T }[] {
    const down = Math.ceil(miles / 69 / this.size);
    const across = Math.ceil(miles / (69 * Math.max(0.2, Math.cos(at.lat * RAD))) / this.size);
    const row = Math.floor(at.lat / this.size);
    const col = Math.floor(at.lng / this.size);
    const found: { miles: number; item: T }[] = [];
    for (let i = row - down; i <= row + down; i += 1) {
      for (let j = col - across; j <= col + across; j += 1) {
        for (const item of this.cells.get(`${i},${j}`) ?? []) {
          const away = milesBetween(at, item);
          if (away <= miles) found.push({ miles: away, item });
        }
      }
    }
    return found;
  }

  /** The closest point within `limit` miles, looking in wider and wider circles. */
  nearest(at: Point, limit: number, skip?: (item: T, miles: number) => boolean): { miles: number; item: T } | null {
    for (let reach = Math.min(limit, this.size * 50); ; reach = Math.min(limit, reach * 4)) {
      let best: { miles: number; item: T } | null = null;
      for (const hit of this.within(at, reach)) {
        if (skip?.(hit.item, hit.miles)) continue;
        if (!best || hit.miles < best.miles) best = hit;
      }
      if (best || reach >= limit) return best;
    }
  }
}

const STREET_WORDS: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", road: "rd", boulevard: "blvd", drive: "dr", highway: "hwy", lane: "ln",
  parkway: "pkwy", mount: "mt", saint: "st", fort: "ft", first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th", sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th", north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw",
};
const DIRECTION = /^(n|s|e|w|ne|nw|se|sw)$/;

/** Numbered roads go by many names: US-1, US Hwy 1, Highway 1, State Road 7, SR 7, FM812, I-35, TX-36. US #1 is a road, but Ranch Rd #5 is a unit. */
const NUMBERED_ROAD =
  /\b(?:u\s?s|state|st|county|co|ranch|old)?[\s-]*(?:farm to market|ranch to market|interstate|highway|hwy|road|rd|route|rte|rt|sr|cr|fm|rm|us|i|tx|ny|co|ca|fl)[\s.-]*(?:hwy|highway|rte|route|rd|road|no)?[\s.-]*(\d{1,4})\b(?!\s*(?:st|nd|rd|th)\b)/i;

/** House number and first word of the street, or null without a number. "27-02 Astoria" is number 2702. */
export function streetParts(address: string | null | undefined): { number: string; street: string } | null {
  const whole = (address ?? "").split(",")[0].trim();
  const road = /^\d+\S*\s+(.*)$/.exec(whole)?.[1] ?? "";
  const numbered = NUMBERED_ROAD.exec(road.replace(/\./g, "").replace(/\b(us|hwy|highway)\s+one\b/i, "$1 1").replace(/\b(us|hwy|highway|route|rte|sr|cr)\s*#\s*(?=\d)/i, "$1 ").replace(/^(?:(?:north|south)(?:east|west)?|east|west|[ns][ew]|[nsew])\s+/i, ""));
  const words = (numbered?.index === 0 ? `${/^\S+/.exec(whole)?.[0]} road${numbered[1]}` : whole)
    .toLowerCase()
    .replace(/^(\d+)-(\d+)\b/, "$1$2")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => STREET_WORDS[word] ?? word);
  const number = /^\d+/.exec(words[0] ?? "")?.[0];
  const street = words.slice(1).find((word) => !DIRECTION.test(word));
  // 120th Street is sometimes written 120 Street.
  return number && street ? { number, street: street.replace(/^(\d+)(?:st|nd|rd|th)$/, "$1") } : null;
}

export function zip5(value: string | null | undefined) {
  return /\d{5}/.exec(value ?? "")?.[0] ?? null;
}

/** Same number, street and ZIP code give the same key. */
export function addressKey(address: string | null | undefined, zip: string | null | undefined) {
  const parts = streetParts(address);
  const code = zip5(zip);
  return parts && code ? `${parts.number}|${parts.street}|${code}` : null;
}

/**
 * The suite or unit, as "9" or "b": "1200 Main St Ste 9", "1200 Main St, Unit B", "1200 Main St #9". Null when there is
 * none. Two listings at one street number with different units are two stores (a strip mall).
 */
export function unitOf(address: string | null | undefined) {
  // The street after the house number. A bare numbered road ("US Hwy #1", "SR #7", "County Road #12") is not a unit;
  // a named one with a number after it ("Old Dixie Hwy #4") is.
  let text = (address ?? "").split(",").slice(0, 2).join(" ").toLowerCase().replace(/^\s*\d+\S*\s*/, "");
  text = text.replace(/^(?:(?:[nsew]|north|south|east|west)\s+)?(?:(?:u\s?s|state|county|st|co)\s+)?(?:hwy|highway|route|rte|rt|road|rd|sr|cr|fm|rm|us)\s*#\s*\d+/, " ");
  const token = "([a-z]?\\d+[a-z]?(?:-[a-z0-9]+)?|[a-z](?:-?\\d+)?)\\b";
  for (const prefix of ["\\b(?:ste|suite|unit|apt|space|spc)\\b\\.?\\s*#?\\s*", "#\\s*", "\\b(?:bldg|building)\\b\\.?\\s*#?\\s*"]) {
    const unit = new RegExp(prefix + token).exec(text);
    if (unit) return unit[1];
  }
  return null;
}

/** Words that say what a store sells or where it is, not whose it is. */
const GENERIC = new Set(
  ("the and of inc llc co corp store stores shop shops liquor liquors spirits spirit wine wines beer package fine discount " +
    "market markets mart amp a at in food foods mini gas station fuel convenience grocery groceries deli beverage beverages smoke vape tobacco " +
    "cigar cafe coffee house bar pub lounge grill kava natural health organic company").split(" "),
);

/** "Shell #12 – Tampa, FL (12 Main St)" is "Shell": HubSpot names often carry the city and address. */
export function ownName(name: string | null | undefined) {
  const text = (name ?? "").replace(/\([^)]*\)/g, " ").replace(/#\s*\d+\w*/g, " ").trim();
  const head = text.split(/\s+[-–—|@]\s*|\s*[–—|]\s+/)[0].trim();
  return head.length > 2 ? head : text;
}

function plainWords(name: string | null | undefined) {
  return ownName(name)
    .toLowerCase()
    .replace(/&amp;/g, " ")
    .replace(/['’`]/g, "")
    .replace(/\b7\s*-?\s*(?:11|eleven)\b/g, "seveneleven")
    .replace(/\bam\s*\/?\s*pm\b/g, "ampm")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** `ignore` holds words such as the city, which many stores in one place share. */
export function nameWords(name: string | null | undefined, ignore?: ReadonlySet<string>) {
  return plainWords(name).filter((word) => !GENERIC.has(word) && !ignore?.has(word));
}

function placeWords(...places: (string | null | undefined)[]) {
  return new Set(places.flatMap((place) => (place ?? "").toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/)).filter(Boolean));
}

/** 0 to 1: how alike two names are, by pairs of letters. Falls back to every word when a name is all generic words. */
export function nameLikeness(a: string, b: string, ignore?: ReadonlySet<string>) {
  const own = nameWords(a, ignore).length > 0 && nameWords(b, ignore).length > 0;
  const pairs = (name: string) => {
    const text = ` ${(own ? nameWords(name, ignore) : plainWords(name)).join(" ")} `;
    const set = new Set<string>();
    for (let i = 0; i < text.length - 1; i += 1) set.add(text.slice(i, i + 2));
    return set;
  };
  const left = pairs(a);
  const right = pairs(b);
  let shared = 0;
  for (const pair of left) if (right.has(pair)) shared += 1;
  return left.size + right.size ? (2 * shared) / (left.size + right.size) : 0;
}

export type Comparable = { names: readonly string[]; address: string | null; city: string | null; zip: string | null };

/**
 * Whether a store listing is this HubSpot company. `miles` is null when the company has no map position.
 * - match: the same address and a name in common, or next door with a name in common, or a close name within 1/4 mile.
 * - maybe: the same address under another name, or a close name within a mile (or in the same ZIP code, with no position).
 */
export function compareStores(company: Comparable, listing: Comparable, miles: number | null): "match" | "maybe" | null {
  const a = streetParts(company.address);
  const b = streetParts(listing.address);
  const zip = zip5(company.zip);
  const sameZip = zip != null && zip === zip5(listing.zip);
  const sameAddress =
    a != null && b != null && a.number === b.number && a.street === b.street && (miles != null ? miles <= 0.5 : sameZip);
  const ignore = placeWords(company.city, listing.city);
  let like = 0;
  let shared = false;
  for (const left of company.names) {
    const words = nameWords(left, ignore).filter((word) => word.length > 2);
    for (const right of listing.names) {
      like = Math.max(like, nameLikeness(left, right, ignore));
      shared ||= nameWords(right, ignore).some((word) => words.includes(word));
    }
  }
  if (sameAddress) return shared || like >= 0.5 ? "match" : "maybe";
  if (miles == null) {
    // No position and no matching ZIP code: the street address with the same city or the same name is worth a look.
    const sameCity = Boolean(company.city) && company.city?.toLowerCase() === listing.city?.toLowerCase();
    if (a != null && b != null && a.number === b.number && a.street === b.street) {
      if (sameCity) return shared || like >= 0.5 ? "match" : "maybe";
      // ZIP codes that start differently are different parts of the state.
      const other = zip5(listing.zip);
      if ((shared || like >= 0.6) && !(zip && other && zip.slice(0, 3) !== other.slice(0, 3))) return "maybe";
    }
    return sameZip && like >= 0.6 ? "maybe" : null;
  }
  if (miles <= 0.062 && shared) return "match";
  if (miles <= 0.25 && like >= 0.6) return "match";
  if (miles <= 0.02 || (miles <= 1 && like >= 0.6)) return "maybe";
  return null;
}

/** Same street number, street and ZIP code. */
export function sameAddress(a: Pick<Comparable, "address" | "zip">, b: Pick<Comparable, "address" | "zip">) {
  const key = addressKey(a.address, a.zip);
  return key != null && key === addressKey(b.address, b.zip);
}

/** Squares of 0.01 degrees, so stores near a customer can be read from the database by square. */
export function cellOf(lat: number, lng: number) {
  return Math.floor(lat * 100) * 40_000 + Math.floor((lng + 180) * 100);
}

/** The squares that cover at least half a mile around a point. */
export function cellsAround(at: Point) {
  const own = cellOf(at.lat, at.lng);
  const across = at.lat > 45 ? 2 : 1;
  const cells: number[] = [];
  for (let i = -1; i <= 1; i += 1) for (let j = -across; j <= across; j += 1) cells.push(own + i * 40_000 + j);
  return cells;
}
