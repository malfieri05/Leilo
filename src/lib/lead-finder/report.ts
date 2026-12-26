import { isDistributorIndustry } from "@/config/distributor-industries";
import { LICENSE_STATES, MAX_LEADS, type LeadType } from "@/config/lead-finder";
import type { LeadFilters } from "@/lib/lead-finder/filters";
import { LicenseBook, type LicenseInfo } from "@/lib/lead-finder/license-book";
import { addressKey, compareStores, milesBetween, PointGrid, sameAddress, streetParts, unitOf, zip5, type Point } from "@/lib/lead-finder/match";
import type { Religion } from "@/lib/lead-finder/religion";

/** The report itself, worked out from rows already read. No database access, so it can be tested alone. */

export type AreaFacts = {
  income: number | null;
  density: number | null;
  jobs: number | null;
  married: number | null;
  single: number | null;
  age21: number | null;
  age35: number | null;
  age45: number | null;
  age65: number | null;
  gym: number | null;
  grocery: number | null;
  yoga: number | null;
  kava: number | null;
  smoke: number | null;
};

export type NearCustomer = { name: string; href: string | null; miles: number };

export type Lead = AreaFacts & {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string;
  zip: string | null;
  county: string | null;
  phone: string | null;
  website: string | null;
  chain: boolean;
  lat: number;
  lng: number;
  /** Null when no official file is checked for this state and type. */
  license: LicenseInfo | null;
  customer: NearCustomer | null;
  partners: string[];
  /** Only on "Possible existing account" rows. */
  maybe?: { name: string; type: string | null; href: string };
};

export type WinBack = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  county: string | null;
  phone: string | null;
  website: string | null;
  lastOrder: string | null;
  state?: string;
  zip?: string | null;
  href: string;
  lat: number | null;
  lng: number | null;
  customer: NearCustomer | null;
  partners: string[];
  license: LicenseInfo | null;
  /** Whether the store data lists it as open today. */
  listed: boolean;
};

/** stateLicensed: how many of the state's found customers the license check also confirms. Only where licenses are checked. */
export type Coverage = { found: number; customers: number; stateFound: number; stateCustomers: number; stateLicensed?: number };

export type SourceNote = { key: string; date: string; loadedAt: string };

export type LeadReport = {
  filters: LeadFilters;
  leads: Lead[];
  possible: Lead[];
  /**
   * Listings of a license-checked type with no active license found, so not counted as leads. Shown in their own list
   * so a real store the license file writes differently is not lost. Missing on reports saved before Dec 26, 2026.
   */
  unlicensed?: Lead[];
  /** How many there were before the list was cut to fit. */
  unlicensedTotal?: number;
  winBack: WinBack[];
  /** Current customers around the area, for the map. */
  customers: { name: string; href: string | null; lat: number; lng: number }[];
  counts: { listings: number; noLicense: number; repeats: number; inHubSpot: number; pastCustomers: number; leads: number };
  coverage: Coverage;
  licenseChecked: boolean;
  counties: { name: string; leads: number; religion: Religion | null }[];
  sources: SourceNote[];
  /** HubSpot companies in the state with no address or map position, so no listing can be matched to them. */
  unchecked?: number;
  /** The same, for companies that have no state in HubSpot either. They could be anywhere. */
  uncheckedNoState?: number;
  /** Partners with a city that has no map position, so their area is only partly known. */
  partnerGaps?: string[];
};

export type PlaceRow = Omit<Lead, "license" | "customer" | "partners" | "maybe" | "county"> & { countyFips: string | null };
export type CompanyRow = { id: string; name: string; address: string | null; city: string | null; zip: string | null; type: string | null; lat: number | null; lng: number | null; href: string; inState?: boolean };
export type DoorRow = { id: string; name: string; address: string; city: string; region: string; lat: number | null; lng: number | null; href: string | null; past: boolean; industry: string | null; lastOrder: string | null };
export type PartnerArea = { id: string; name: string; states: string[]; counties: string[]; metros: Point[]; unplaced?: boolean };

export const isPast = (type: string | null) => /past customer/i.test(type ?? "");

/** Same radius as the circles on the DSD map (METRO_RADIUS_METERS in dsd-territory-map.tsx). */
const METRO_MILES = 40;

export function countyKey(state: string, name: string) {
  return `${state}|${name.toLowerCase().replace(/\b(county|parish|borough|census area|municipality|planning region)\b/g, "").replace(/\./g, "").replace(/\s+/g, " ").trim()}`;
}

export function partnersAt(partners: readonly PartnerArea[], state: string, county: string | null, at: Point | null) {
  const key = county ? countyKey(state, county) : null;
  return partners.filter(
    (partner) =>
      partner.states.includes(state) || (key != null && partner.counties.includes(key)) ||
      (at != null && partner.metros.some((metro) => milesBetween(metro, at) <= METRO_MILES)),
  );
}

export function licenseNeeded(type: LeadType, state: string) {
  return type === "Liquor Store" && (LICENSE_STATES as readonly string[]).includes(state);
}

const round = (miles: number) => Math.round(miles * 10) / 10;
const located = <T extends { lat: number | null; lng: number | null }>(rows: readonly T[]) =>
  rows.filter((row): row is T & Point => row.lat != null && row.lng != null);

export function buildReport(input: {
  filters: LeadFilters;
  places: PlaceRow[];
  companies: CompanyRow[];
  doors: DoorRow[];
  partners: PartnerArea[];
  licenses: (LicenseInfo & { key: string })[];
  counties: { fips: string; name: string; religion: Religion | null }[];
  coverage: Coverage;
  sources: SourceNote[];
  /** Every listing's county by position, whatever the filters, to place Past Customers. Defaults to `places`. */
  countyPoints?: (Point & { countyFips: string | null })[];
}): LeadReport {
  const { filters, partners } = input;
  const needsLicense = licenseNeeded(filters.type, filters.state);
  const countyNames = new Map(input.counties.map((county) => [county.fips, county.name]));
  const licenses = new LicenseBook(input.licenses);

  // Distributors and sub-distributors (by Industry Type) are not customers, the same rule as the customer count.
  const current = located(input.doors.filter((door) => !door.past && !isDistributorIndustry(door.industry)));
  const customerGrid = new PointGrid(current, 0.25);
  const nearestCustomer = (at: Point): NearCustomer | null => {
    const hit = customerGrid.nearest(at, 1500);
    return hit ? { name: hit.item.name, href: hit.item.href, miles: round(hit.miles) } : null;
  };
  const allows = (customer: NearCustomer | null, covering: PartnerArea[]) => {
    if (filters.within != null && !(customer && customer.miles <= filters.within)) return false;
    if (filters.partner === "none") return covering.length === 0;
    if (filters.partner === "covered") return covering.length > 0;
    return !filters.partner || covering.some((partner) => partner.id === filters.partner);
  };

  const companyGrid = new PointGrid(located(input.companies), 0.05);
  const byZip = new Map<string, CompanyRow[]>();
  const byStreet = new Map<string, CompanyRow[]>();
  const street = (address: string | null) => {
    const parts = streetParts(address);
    return parts ? `${parts.number}|${parts.street}` : null;
  };
  let unchecked = 0;
  let uncheckedNoState = 0;
  // Every company, pinned or not: a pin can be off, so the same street address is checked whatever the distance.
  for (const company of input.companies) {
    const zip = zip5(company.zip);
    const key = street(company.address);
    if (zip) byZip.set(zip, [...(byZip.get(zip) ?? []), company]);
    if (key) byStreet.set(key, [...(byStreet.get(key) ?? []), company]);
    if (company.lat == null && !zip && !key) {
      if (company.inState) unchecked += 1;
      else uncheckedNoState += 1;
    }
  }

  const counts = { listings: 0, noLicense: 0, repeats: 0, inHubSpot: 0, pastCustomers: 0, leads: 0 };
  const leads: Lead[] = [];
  const possible: Lead[] = [];
  const unlicensed: Lead[] = [];
  const matchedPast = new Map<string, { place: PlaceRow; license: LicenseInfo | null }>();
  const taken = new Map<string, Taken[]>();
  // Apart, so a listing with no license never makes a licensed store at its address a repeat.
  const takenUnlicensed = new Map<string, Taken[]>();
  const noLicenseRows: { place: PlaceRow; key: string | null; lead: Lead }[] = [];
  // Each license goes to the one listing it fits best, worked out from every listing so the order does not matter.
  const assigned = needsLicense ? licenses.assign(input.places) : null;
  const placesById = new Map(input.places.map((place) => [place.id, place]));

  /** HubSpot companies that are this listing: by pin within a mile, or at the same street address whatever the pin. */
  const compare = (at: PlaceRow, names: string[]) => {
    const listing = { names, address: at.address, city: at.city, zip: at.zip };
    // A pinned company found by address counts only at the same street address, as if next door (miles 0): its pin may
    // be off. One with no pin, or no ZIP code to check the address by, is compared by address and name alone (null).
    const byAddress = [...new Set([...(byZip.get(zip5(at.zip) ?? "") ?? []), ...(byStreet.get(street(at.address) ?? "") ?? [])])].flatMap((item): { miles: number | null; item: CompanyRow }[] =>
      item.lat == null || !zip5(item.zip) ? [{ miles: null, item }] : sameAddress(item, at) ? [{ miles: 0, item }] : [],
    );
    const near: { miles: number | null; item: CompanyRow }[] = [...companyGrid.within(at, 1), ...byAddress].sort((a, b) => (a.miles ?? 9) - (b.miles ?? 9));
    const matches: CompanyRow[] = [];
    let maybe: CompanyRow | null = null;
    for (const { miles, item } of near) {
      const same = compareStores({ names: [item.name], address: item.address, city: item.city, zip: item.zip }, listing, miles);
      if (same === "match") matches.push(item);
      // A company at the same address is a likelier match than one that is only close by.
      else if (same === "maybe" && (!maybe || (!sameAddress(maybe, at) && sameAddress(item, at)))) maybe = item;
    }
    return { matches, maybe };
  };

  for (const place of input.places) {
    const customer = nearestCustomer(place);
    const county = countyNames.get(place.countyFips ?? "") ?? null;
    const covering = partnersAt(partners, place.state, county, place);
    if (!allows(customer, covering)) continue;
    counts.listings += 1;
    const key = addressKey(place.address, place.zip);
    const held = assigned?.held.get(place.id) ?? null;
    const license = held?.license ?? null;
    const row = (): Lead => {
      const lead: Lead & { countyFips?: unknown } = { ...place, county, license, customer, partners: covering.map((partner) => partner.name) };
      delete lead.countyFips;
      return lead;
    };
    const noLicense = needsLicense && !license;
    if (noLicense) counts.noLicense += 1;
    // One license is one store, however many times it is listed: the listing that fits it best keeps it.
    else if ((held && !held.owner) || isRepeat(taken, { place, license }, key, filters.type)) {
      counts.repeats += 1;
      continue;
    }
    // A store trades under its listing name or the name on its license. Every listing at its license's own address is
    // the same place, so a HubSpot company that is any of them is this store.
    const names = license?.name ? [place.name, license.name] : [place.name];
    const found = compare(place, names);
    const matches = [...found.matches];
    let maybe = found.maybe;
    for (const id of license ? (assigned?.atAddress.get(license.number) ?? []) : []) {
      const other = placesById.get(id);
      // Another suite at the street number is another store.
      const units = [unitOf(place.address), unitOf(other?.address)];
      if (!other || other.id === place.id || (units[0] && units[1] && units[0] !== units[1])) continue;
      const there = compare(other, [other.name, ...(license?.name ? [license.name] : [])]);
      matches.push(...there.matches);
      maybe ??= there.maybe;
    }
    // A listing with no license is not a lead, but one that is no HubSpot company is listed apart, so it is not lost.
    if (noLicense) {
      // Checked against the licensed stores after the loop, once all of them are known.
      if (!matches.length && !maybe) noLicenseRows.push({ place, key, lead: row() });
      continue;
    }
    if (matches.length) {
      const past = matches.filter((company) => isPast(company.type));
      // A store with a current record as well as a past one is still a customer.
      if (past.length && matches.every((company) => isPast(company.type) || !/customer/i.test(company.type ?? ""))) {
        counts.pastCustomers += 1;
        matchedPast.set(past[0].id, { place, license });
      } else counts.inHubSpot += 1;
      continue;
    }
    const lead = row();
    if (maybe) possible.push({ ...lead, maybe: { name: maybe.name, type: maybe.type, href: maybe.href } });
    else leads.push(lead);
  }

  const byDistance = (a: { customer: NearCustomer | null; name: string }, b: { customer: NearCustomer | null; name: string }) =>
    (a.customer?.miles ?? 1e6) - (b.customer?.miles ?? 1e6) || a.name.localeCompare(b.name);
  leads.sort(byDistance);
  possible.sort(byDistance);
  // It is a repeat only of a listing with the same name nearby.
  for (const { place, key, lead } of noLicenseRows) {
    if (!isRepeat(taken, { place, license: null }, key, filters.type, { record: false, byName: true }) && !isRepeat(takenUnlicensed, { place, license: null }, key, filters.type)) unlicensed.push(lead);
  }
  unlicensed.sort(byDistance);
  counts.leads = leads.length;

  /* Win back: this area's Past Customers of the type, and any past customer matched to a listing of the type. */
  const placeGrid = new PointGrid(input.countyPoints ?? input.places, 0.1);
  const doorsById = new Map(input.doors.map((door) => [door.id, door]));
  const winBack: WinBack[] = [];
  const add = (company: CompanyRow, match: { place: PlaceRow; license: LicenseInfo | null } | null) => {
    const door = doorsById.get(company.id);
    const at = company.lat != null && company.lng != null ? { lat: company.lat, lng: company.lng } : match ? { lat: match.place.lat, lng: match.place.lng } : null;
    const fips = match?.place.countyFips ?? (at ? placeGrid.nearest(at, 15)?.item.countyFips : null) ?? null;
    if (filters.county && fips !== filters.county) return;
    if (filters.city && !match && company.city?.toLowerCase() !== filters.city.toLowerCase()) return;
    const customer = at ? nearestCustomer(at) : null;
    const county = countyNames.get(fips ?? "") ?? null;
    const covering = partnersAt(partners, filters.state, county, at);
    if (!allows(customer, covering)) return;
    winBack.push({
      id: company.id,
      name: company.name,
      address: company.address?.split(",")[0]?.trim() || match?.place.address || null,
      city: company.city ?? match?.place.city ?? null,
      county,
      phone: match?.place.phone ?? null,
      website: match?.place.website ?? null,
      lastOrder: door?.lastOrder ?? null,
      state: filters.state,
      zip: zip5(company.zip) ?? match?.place.zip ?? null,
      href: company.href,
      lat: at?.lat ?? null,
      lng: at?.lng ?? null,
      customer,
      partners: covering.map((partner) => partner.name),
      license: match?.license ?? (needsLicense ? licenses.find(company) : null),
      listed: match != null,
    });
  };
  for (const company of input.companies) {
    const match = matchedPast.get(company.id) ?? null;
    if (match || (isPast(company.type) && doorsById.get(company.id)?.industry === filters.type)) add(company, match);
  }
  winBack.sort(byDistance);

  const kept = leads.slice(0, MAX_LEADS);
  const perCounty = new Map<string, number>();
  for (const lead of leads) if (lead.county) perCounty.set(lead.county, (perCounty.get(lead.county) ?? 0) + 1);
  return {
    filters: { ...filters, countyName: filters.county ? countyNames.get(filters.county) : undefined, partnerName: partners.find((partner) => partner.id === filters.partner)?.name },
    leads: kept,
    possible: possible.slice(0, MAX_LEADS),
    ...(needsLicense ? { unlicensed: unlicensed.slice(0, MAX_LEADS), unlicensedTotal: unlicensed.length } : {}),
    winBack,
    customers: customersNear(current, [...kept, ...possible]),
    counts,
    coverage: input.coverage,
    licenseChecked: needsLicense,
    counties: [...perCounty].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, total]) => ({
      name,
      leads: total,
      religion: input.counties.find((county) => county.name === name)?.religion ?? null,
    })),
    sources: input.sources,
    unchecked,
    uncheckedNoState,
    partnerGaps: partners.filter((partner) => partner.unplaced).map((partner) => partner.name),
  };
}

type Taken = { place: PlaceRow; license: LicenseInfo | null };

/**
 * The source often lists one store twice. Same address, or the same name within about 150 feet, is one store. At one
 * street number, different suite numbers make two stores; so do different licenses under names that do not agree (one
 * store can hold two licenses). `byName` only counts the same name; `record: false` only looks.
 */
function isRepeat(taken: Map<string, Taken[]>, current: Taken, key: string | null, type: LeadType, options: { record?: boolean; byName?: boolean } = {}) {
  const { place } = current;
  const unit = unitOf(place.address);
  const spot = `${place.lat.toFixed(2)},${place.lng.toFixed(2)}`;
  const seen = [...(key ? (taken.get(key) ?? []) : []), ...(taken.get(spot) ?? [])];
  // Several bars or cafes can share one street number; two gas stations or liquor stores do not.
  const sharesAddress = type === "On-Premise" || type === "Cafe/Coffee Shop";
  const repeat = seen.some(({ place: other, license }) => {
    const otherUnit = unitOf(other.address);
    if (unit && otherUnit && unit !== otherUnit) return false;
    const sameKey = key != null && addressKey(other.address, other.zip) === key;
    const like = compareStores(
      { names: [other.name, ...(license ? [license.name] : [])], address: null, city: other.city, zip: null },
      { names: [place.name, ...(current.license ? [current.license.name] : [])], address: null, city: place.city, zip: null },
      milesBetween(other, place),
    );
    if (like === "match" && (sameKey || milesBetween(other, place) <= 0.03)) return true;
    if (options.byName || sharesAddress || !sameKey) return false;
    return !(license && current.license && license.number !== current.license.number);
  });
  if (!repeat && options.record !== false) for (const slot of key ? [key, spot] : [spot]) taken.set(slot, [...(taken.get(slot) ?? []), current]);
  return repeat;
}

/** Customers inside the box around the listed stores, plus about 10 miles. */
function customersNear(doors: readonly (DoorRow & Point)[], stores: readonly Point[]) {
  if (!stores.length) return [];
  let [south, north, west, east] = [90, -90, 180, -180];
  for (const store of stores) {
    south = Math.min(south, store.lat);
    north = Math.max(north, store.lat);
    west = Math.min(west, store.lng);
    east = Math.max(east, store.lng);
  }
  return doors
    .filter((door) => door.lat >= south - 0.15 && door.lat <= north + 0.15 && door.lng >= west - 0.2 && door.lng <= east + 0.2)
    .map((door) => ({ name: door.name, href: door.href, lat: door.lat, lng: door.lng }));
}

/** Current customers of a type that the listings contain. */
export function measureCoverage(customers: readonly DoorRow[], zips: ReadonlyMap<string, string | null>, listings: readonly Pick<PlaceRow, "name" | "address" | "city" | "zip" | "lat" | "lng">[], state: string, licenses?: LicenseBook): Coverage {
  const grid = new PointGrid(listings, 0.02);
  const byZip = new Map<string, Pick<PlaceRow, "name" | "address" | "city" | "zip" | "lat" | "lng">[]>();
  for (const listing of listings) {
    const zip = zip5(listing.zip);
    if (zip) byZip.set(zip, [...(byZip.get(zip) ?? []), listing]);
  }
  const coverage: Coverage = { found: 0, customers: 0, stateFound: 0, stateCustomers: 0, ...(licenses ? { stateLicensed: 0 } : {}) };
  for (const door of customers) {
    const zip = zips.get(door.id) ?? null;
    const at = door.lat != null && door.lng != null ? { lat: door.lat, lng: door.lng } : null;
    const near: { miles: number | null; item: Pick<PlaceRow, "name" | "address" | "city" | "zip"> }[] = at
      ? grid.within(at, 0.5)
      : (byZip.get(zip5(zip) ?? "") ?? []).map((item) => ({ miles: null, item }));
    // The type is already the same, so the same street address is enough.
    const found = near.filter(({ miles, item }) => {
      const same = compareStores({ names: [door.name], address: door.address, city: door.city, zip }, { names: [item.name], address: item.address, city: item.city, zip: item.zip }, miles);
      return same === "match" || (same === "maybe" && sameAddress({ address: door.address, zip }, item));
    });
    coverage.customers += 1;
    if (found.length) coverage.found += 1;
    if (door.region === state) {
      coverage.stateCustomers += 1;
      if (found.length) coverage.stateFound += 1;
      if (licenses && found.some(({ item }) => licenses.find(item))) coverage.stateLicensed = (coverage.stateLicensed ?? 0) + 1;
    }
  }
  return coverage;
}
