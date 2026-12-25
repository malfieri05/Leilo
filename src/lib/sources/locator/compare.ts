import { normalizeStateCode } from "@/lib/sources/landed-state";

/**
 * Compares the Find Us sheet with HubSpot companies. Pure: it reads nothing and writes nothing.
 *
 * A sheet row and a company are the same store when, in this order:
 *  1. the street matches (house number and street, abbreviations and suites aside) in the same ZIP or the same city;
 *     the company's Census address, the one behind its map pin, counts as its street too;
 *  2. the ZIP and house number match, the streets share a word and the names are similar;
 *     or, when a ZIP is missing or wrong, the same in one state, unless the ZIPs are in different areas;
 *  3. the name matches in the same city and state, and only one row and one company fit;
 *  4. the company has no street in HubSpot, the name is similar in the same city and state, and only that pair fits.
 * Each row and each company is used once. Among several companies that fit, one with a similar name wins, then a listed
 * one, then the closest name. A leftover row at the same street as a matched company is a second row for that store.
 */
export type SheetRow = { index: number; title: string; address: string };
export type LocatorCompany = {
  id: string;
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  /** The address the Census matched, "1855 INDUSTRIAL ST, LOS ANGELES, CA, 90021". */
  geocoded?: string | null;
  /** On the Retailer Map's default set. */
  listed: boolean;
};
/** "Falcon Wings llc", "BMB Oil, INC": a company's legal name, not what the sign on the store says. */
export function looksLikeLegalName(name: string) {
  return /\b(l\.?\s?l\.?\s?c|l\.?l\.?p|inc|incorporated|corp|corporation|ltd|d\.?\/?b\.?\/?a)\b/i.test(name);
}

export type MatchKind = "street" | "near street" | "name and city";
export type LocatorMatch<C extends LocatorCompany = LocatorCompany> = {
  row: SheetRow;
  company: C;
  by: MatchKind;
  nameDiffers: boolean;
  addressDiffers: boolean;
};

const STREET_WORDS: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", road: "rd", boulevard: "blvd", drive: "dr", lane: "ln", court: "ct", place: "pl",
  highway: "hwy", hiway: "hwy", parkway: "pkwy", circle: "cir", terrace: "ter", trail: "trl", square: "sq", turnpike: "tpke", expressway: "expy",
  freeway: "fwy", plaza: "plz", center: "ctr", centre: "ctr", north: "n", south: "s", east: "e", west: "w", northeast: "ne",
  northwest: "nw", southeast: "se", southwest: "sw", saint: "st", mount: "mt", fort: "ft", county: "co", route: "rt", rte: "rt",
  first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th", sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th",
};
const UNIT = /(?:\b(?:suite|ste|unit|untie|apt|bldg|building|space|spc|shop|room|rm|floor|fl)\b\.?\s*#?\s*[a-z0-9-]*|#\s*[a-z0-9-]+)/gi;
const WEAK_WORDS = new Set([...Object.values(STREET_WORDS).filter((word) => !/^\d/.test(word)), "us", "state", "the", "old"]);
const NAME_NOISE = new Set(["the", "inc", "llc", "ltd", "co", "corp", "and", "store", "shop"]);

const words = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[̀-ͯ'’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

/** "4405 North Federal Highway, Ste 3" and "4405 N Federal Hwy" both give "4405 n federal hwy". */
export function streetKey(street: string) {
  const line = street.replace(/^(\s*\d+)-(\d+)\b/, "$1$2").replace(UNIT, " ");
  return words(line).map((word) => STREET_WORDS[word] ?? word).join(" ");
}

const cityKey = (city: string) => words(city).map((word) => STREET_WORDS[word] ?? word).join(" ");
const zipKey = (zip: string) => {
  const digits = zip.trim().match(/^\d{4,5}/)?.[0] ?? "";
  return digits ? digits.padStart(5, "0") : "";
};
const houseNumber = (street: string) => street.match(/^\d+/)?.[0] ?? "";

/** One text address into parts, read from the end: ZIP, state, city, and the rest is the street. */
export function splitAddress(address: string) {
  let rest = address.replace(/\s+/g, " ").replace(/,?\s*(usa|united states)\s*$/i, "").trim();
  let zip = "";
  const tail = rest.match(/(?:^|[\s,])(\d{4,5})(?:-\d{4})?\s*$/);
  if (tail && !/^\d+$/.test(rest)) {
    zip = zipKey(tail[1]);
    rest = rest.slice(0, tail.index).replace(/[\s,]+$/, "");
  }
  const parts = rest.split(",").map((part) => part.trim()).filter(Boolean);
  let state = "";
  const last = parts.at(-1) ?? "";
  const whole = normalizeStateCode(last);
  if (whole) {
    state = whole;
    parts.pop();
  } else {
    // "Fort Lauderdale FL": the state shares its part with the city.
    const code = last.match(/^(.*\S)\s+([A-Za-z]{2})\.?$/);
    const found = code ? normalizeStateCode(code[2]) : null;
    if (code && found) {
      state = found;
      parts[parts.length - 1] = code[1];
    }
  }
  // "504 Pacific Coast Highway Hermosa Beach CA 90254": no comma says where the street ends, so it all stays street.
  if (parts.length === 1 && /^\d+\S*\s+\S+\s/.test(parts[0])) return { street: parts[0], city: "", state, zip };
  const city = parts.length ? parts.pop()! : "";
  return { street: parts.join(", "), city, state, zip };
}

const nameWords = (name: string) => words(name.replace(/&/g, " and ").replace(/\b7[\s-]*eleven\b/gi, "7-11")).filter((word) => !NAME_NOISE.has(word));
const nameKey = (name: string) => nameWords(name).join("");

/** At least this close: the same store, worded differently. */
export const SIMILAR_NAME = 0.45;

/** 1 for the same name, 0 for no shared word. A name inside the other counts as close ("Wander" and "Wander Hidden Hills"). */
export function nameCloseness(a: string, b: string) {
  if (nameKey(a) === nameKey(b)) return 1;
  const left = new Set(nameWords(a));
  const right = new Set(nameWords(b));
  if (!left.size || !right.size) return 0;
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared ? shared / Math.min(left.size, right.size) - 0.01 : 0;
}

type Place = { street: string; city: string; state: string; zip: string };
const placeOf = (parts: { street: string; city: string; state: string; zip: string }): Place => ({
  street: streetKey(parts.street),
  city: cityKey(parts.city),
  state: normalizeStateCode(parts.state) ?? "",
  zip: zipKey(parts.zip),
});
const streetPlaces = (place: Place) => {
  if (!houseNumber(place.street) || !place.street.includes(" ")) return [];
  return [
    place.zip && `${place.street}|${place.zip}`,
    place.city && place.state && `${place.street}|${place.city}|${place.state}`,
    // A row written without commas has its city at the end of the street.
    place.state && `run-on|${[place.street, place.city].filter(Boolean).join(" ")}|${place.state}`,
  ].filter(Boolean);
};
const strongWords = (street: string) => street.split(" ").slice(1).filter((word) => !WEAK_WORDS.has(word));

/**
 * Rows and companies left without a match that may still be one store: the same house number and ZIP, or the same house
 * number in one state with a street or name in common. Too loose to match on, close enough that a person should look
 * before the company is added next to the row. Each is used once.
 */
export function possibleMatches<C extends LocatorCompany>(rows: SheetRow[], companies: C[]) {
  const known = companies.map((company) => ({ company, place: placeOf(company) }));
  const used = new Set<string>();
  const out = new Map<number, C>();
  for (const row of rows) {
    const place = placeOf(splitAddress(row.address));
    const house = houseNumber(place.street);
    if (!house) continue;
    const scored = known.flatMap(({ company, place: other }) => {
      if (used.has(company.id) || houseNumber(other.street) !== house || (place.state && other.state && place.state !== other.state)) return [];
      const close = nameCloseness(row.title, company.name);
      const theirs = new Set(strongWords(other.street));
      const street = strongWords(place.street).some((word) => theirs.has(word));
      const sameZip = Boolean(place.zip) && place.zip === other.zip;
      const sameCity = Boolean(place.city) && place.city === other.city;
      return sameZip || (street && (sameCity || close > 0)) || (sameCity && close >= SIMILAR_NAME) ? [{ company, close }] : [];
    });
    const best = scored.sort((a, b) => b.close - a.close)[0];
    if (!best) continue;
    used.add(best.company.id);
    out.set(row.index, best.company);
  }
  return out;
}

/**
 * What happens to a row matched to a company that is not listed. A different name may be another store at that address.
 * A company with neither a customer type in ARK nor a Type in HubSpot says nothing about the store, so a person decides.
 */
export function unlistedAction(
  match: Pick<LocatorMatch, "row" | "company">,
  { customer, untyped }: { customer: boolean; untyped: boolean },
): "keep" | "different store" | "no type" | "remove" {
  if (customer) return "keep";
  if (nameCloseness(match.row.title, match.company.name) < SIMILAR_NAME) return "different store";
  return untyped ? "no type" : "remove";
}

export function compareLocator<C extends LocatorCompany>(rows: SheetRow[], companies: C[]) {
  const sheet = rows.map((row) => ({ row, place: placeOf(splitAddress(row.address)) }));
  const known = companies.map((company) => {
    const place = placeOf(company);
    const census = company.geocoded ? placeOf(splitAddress(company.geocoded)) : null;
    return { company, places: census ? [place, census] : [place] };
  });
  const matches: LocatorMatch<C>[] = [];
  const usedRows = new Set<number>();
  const usedCompanies = new Set<string>();

  /** Best pairs first: a similar name, then a listed company, then the closest name, then sheet order. */
  function take(by: MatchKind, keysOf: (place: Place) => string[], accept: (row: Place, company: Place, close: number) => boolean = () => true) {
    const index = new Map<string, { entry: (typeof known)[number]; place: Place }[]>();
    for (const entry of known) {
      if (usedCompanies.has(entry.company.id)) continue;
      for (const place of entry.places) for (const key of keysOf(place)) index.set(key, [...(index.get(key) ?? []), { entry, place }]);
    }
    const pairs: { item: (typeof sheet)[number]; company: C; close: number }[] = [];
    for (const item of sheet) {
      if (usedRows.has(item.row.index)) continue;
      for (const key of keysOf(item.place)) {
        for (const { entry, place } of index.get(key) ?? []) {
          const close = nameCloseness(item.row.title, entry.company.name);
          if (accept(item.place, place, close)) pairs.push({ item, company: entry.company, close });
        }
      }
    }
    const similar = (close: number) => Number(close >= SIMILAR_NAME);
    pairs.sort((a, b) => similar(b.close) - similar(a.close) || Number(b.company.listed) - Number(a.company.listed) || b.close - a.close || a.item.row.index - b.item.row.index);
    for (const pair of pairs) add(pair.item, pair.company, by);
  }

  function add(item: (typeof sheet)[number], company: C, by: MatchKind) {
    if (usedRows.has(item.row.index) || usedCompanies.has(company.id)) return;
    usedRows.add(item.row.index);
    usedCompanies.add(company.id);
    matches.push({ row: item.row, company, by, nameDiffers: nameKey(item.row.title) !== nameKey(company.name), addressDiffers: by !== "street" });
  }

  take("street", streetPlaces);
  const nearKey = (place: Place) => (place.zip && houseNumber(place.street) ? [`${houseNumber(place.street)}|${place.zip}`] : []);
  take("near street", nearKey, (row, company, close) => {
    if (close < SIMILAR_NAME) return false;
    const theirs = new Set(strongWords(company.street));
    return strongWords(row.street).some((word) => theirs.has(word));
  });

  // "1905 NW Evangeline Trwy" with no ZIP on one side: the state stands in for it.
  const stateKey = (place: Place) => (place.state && houseNumber(place.street) ? [`${houseNumber(place.street)}|${place.state}`] : []);
  take("near street", stateKey, (row, company, close) => {
    if (close < SIMILAR_NAME || (row.zip && company.zip && row.zip.slice(0, 3) !== company.zip.slice(0, 3))) return false;
    const theirs = new Set(strongWords(company.street));
    return strongWords(row.street).some((word) => theirs.has(word));
  });

  const byName = <T,>(items: T[], name: (item: T) => string, places: (item: T) => Place[]) => {
    const map = new Map<string, Set<T>>();
    for (const item of items) for (const place of places(item)) {
      if (!nameKey(name(item)) || !place.city || !place.state) continue;
      const key = `${nameKey(name(item))}|${place.city}|${place.state}`;
      map.set(key, (map.get(key) ?? new Set<T>()).add(item));
    }
    return map;
  };
  const freeRows = byName(sheet.filter((item) => !usedRows.has(item.row.index)), (item) => item.row.title, (item) => [item.place]);
  const freeCompanies = byName(known.filter((entry) => !usedCompanies.has(entry.company.id)), (entry) => entry.company.name, (entry) => entry.places);
  for (const [key, items] of freeRows) {
    const entries = freeCompanies.get(key);
    if (items.size === 1 && entries?.size === 1) add([...items][0], [...entries][0].company, "name and city");
  }

  // "Earth Fare – Ocala, FL" with no street in HubSpot is the "Earth Fare" row in Ocala, when there is only one of each.
  const inCity = (place: Place) => (place.city && place.state ? `${place.city}|${place.state}` : "");
  const loose = sheet.filter((item) => !usedRows.has(item.row.index)).flatMap((item) =>
    known
      .filter((entry) => !usedCompanies.has(entry.company.id) && !entry.company.street.trim() && inCity(item.place) && inCity(item.place) === inCity(entry.places[0]))
      .filter((entry) => nameCloseness(item.row.title, entry.company.name) >= SIMILAR_NAME)
      .map((entry) => ({ item, company: entry.company })),
  );
  for (const pair of loose) {
    const alone = loose.every((other) => other === pair || (other.item !== pair.item && other.company !== pair.company));
    if (alone) add(pair.item, pair.company, "name and city");
  }

  // Rows left over that sit at the street of a matched company under a similar name: the store is on the sheet twice.
  const taken = new Map<string, C>();
  for (const { company, places } of known) {
    if (usedCompanies.has(company.id)) for (const place of places) for (const key of streetPlaces(place)) if (!taken.has(key)) taken.set(key, company);
  }
  const duplicates: { row: SheetRow; company: C }[] = [];
  for (const { row, place } of sheet) {
    if (usedRows.has(row.index)) continue;
    const company = streetPlaces(place).map((key) => taken.get(key)).find((found) => found && nameCloseness(row.title, found.name) >= SIMILAR_NAME);
    if (!company) continue;
    usedRows.add(row.index);
    duplicates.push({ row, company });
  }

  return {
    duplicates,
    matches: matches.sort((a, b) => a.row.index - b.row.index),
    unmatchedRows: rows.filter((row) => !usedRows.has(row.index)),
    unmatchedCompanies: companies.filter((company) => !usedCompanies.has(company.id)),
  };
}
