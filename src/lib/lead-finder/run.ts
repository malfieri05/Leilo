import { GROCERY_TYPES, MAX_REPORT_BYTES, MAX_SAVED_REPORTS } from "@/config/lead-finder";
import { ensureSchema, getSql, leiloOrganizationId, type Sql } from "@/lib/db";
import { companyLocationHref } from "@/lib/directory/links";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";
import { typeBit } from "@/lib/lead-finder/classify";
import { AREA_FILTERS, type LeadFilters } from "@/lib/lead-finder/filters";
import { cellsAround } from "@/lib/lead-finder/match";
import { LicenseBook } from "@/lib/lead-finder/license-book";
import type { Religion } from "@/lib/lead-finder/religion";
import {
  buildReport, countyKey, licenseNeeded, measureCoverage,
  type CompanyRow, type DoorRow, type LeadReport, type PartnerArea, type PlaceRow, type SourceNote,
} from "@/lib/lead-finder/report";
import { packJson, unpackJson } from "@/lib/packed-json";
import { loadRetailerMap } from "@/lib/retailer-map-load";
import { cityFromAccountAddress, todayIso } from "@/lib/sources/sales-overview-model";

type Row = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const number = (value: unknown) => (value == null || !Number.isFinite(Number(value)) ? null : Number(value));
const share = (value: unknown) => (value == null ? null : Number(value) / 10);
const miles = (value: unknown) => (value == null ? null : Number(value) / 100);

const PLACE_COLUMNS = `id::text AS id, state, county, name, address, city, zip, phone, website, chain, lat, lng, income, density, jobs, married, single,
  age_21, age_35, age_45, age_65, near_gym, near_grocery, near_yoga, near_kava, near_smoke`;

function toPlace(row: Row): PlaceRow {
  return {
    id: String(row.id), state: String(row.state), countyFips: text(row.county), name: String(row.name), address: text(row.address), city: text(row.city),
    zip: text(row.zip), phone: text(row.phone), website: text(row.website), chain: row.chain === true, lat: Number(row.lat), lng: Number(row.lng),
    income: number(row.income), density: number(row.density), jobs: number(row.jobs), married: share(row.married), single: share(row.single),
    age21: share(row.age_21), age35: share(row.age_35), age45: share(row.age_45), age65: share(row.age_65),
    gym: miles(row.near_gym), grocery: miles(row.near_grocery), yoga: miles(row.near_yoga), kava: miles(row.near_kava), smoke: miles(row.near_smoke),
  };
}

/** A filter value in the column's units: a whole number the column's type can hold. */
export const scaled = (value: number, scale: number) => Math.min(Math.round(value * scale), scale === 1 ? 2_000_000_000 : 32_767);

async function readPlaces(sql: Sql, filters: LeadFilters) {
  const values: unknown[] = [filters.state, typeBit(filters.type)];
  const where = ["state = $1", "(kinds & $2) <> 0"];
  const add = (condition: string, value: unknown) => {
    values.push(value);
    where.push(condition.replace("?", `$${values.length}`));
  };
  if (filters.county) add("county = ?", filters.county);
  if (filters.city) add("lower(city) = lower(?)", filters.city);
  if (filters.ownership) add("chain = ?", filters.ownership === "chain");
  for (const { key, column, side, scale } of AREA_FILTERS) {
    const value = filters[key];
    if (value == null || (key === "groceryMax" && GROCERY_TYPES.includes(filters.type))) continue;
    // Column names come from AREA_FILTERS, never from the browser. A store with no figure is left out.
    add(`${column} ${side === "min" ? ">=" : "<="} ?`, scaled(value, scale));
  }
  return (await sql.query(`SELECT ${PLACE_COLUMNS} FROM lead_places WHERE ${where.join(" AND ")} ORDER BY id`, values)).map(toPlace);
}

/** Listings of the type near each current customer of the type, everywhere, to see how many the source has. */
async function readCoverageListings(sql: Sql, type: LeadFilters["type"], customers: DoorRow[], zips: ReadonlyMap<string, string | null>) {
  const cells = [...new Set(customers.flatMap((door) => (door.lat != null && door.lng != null ? cellsAround({ lat: door.lat, lng: door.lng }) : [])))];
  const lost = customers.filter((door) => door.lat == null);
  const lostZips = [...new Set(lost.map((door) => zips.get(door.id)).filter((zip): zip is string => Boolean(zip)))];
  const lostStates = [...new Set(lost.map((door) => door.region).filter(Boolean))];
  const columns = "id::text AS id, name, address, city, zip, lat, lng";
  const [near, sameZip] = await Promise.all([
    sql.query(`SELECT ${columns} FROM lead_places WHERE cell = ANY($1::int[]) AND (kinds & $2) <> 0`, [cells, typeBit(type)]),
    lostZips.length ? sql.query(`SELECT ${columns} FROM lead_places WHERE state = ANY($1::text[]) AND zip = ANY($2::text[]) AND (kinds & $3) <> 0`, [lostStates, lostZips, typeBit(type)]) : [],
  ]);
  return [...new Map([...near, ...sameZip].map((row) => [String(row.id), toPlace(row)])).values()];
}

async function readDoors(): Promise<DoorRow[]> {
  const map = await loadRetailerMap(todayIso());
  if (map.state !== "ready") throw new Error(map.state === "error" ? map.message : "The database is not connected.");
  return map.doors.map((door) => ({
    id: String(door.accountId ?? door.id), name: door.name, address: door.address, city: door.city, region: door.region,
    lat: number(door.lat), lng: number(door.lng), href: door.href ?? null, past: door.customerType === "past",
    industry: door.industryType ?? null, lastOrder: door.lastShip ?? null,
  }));
}

/** Throws when the map cannot be read, so a report never says "no partner" by mistake. */
export async function readPartnerAreas(): Promise<PartnerArea[]> {
  const map = await loadDsdTerritoryMap();
  if (map.state !== "ready") throw new Error("The DSD partner areas could not be read. Try again in a minute.");
  return map.partners
    .filter((partner) => partner.states.length || partner.counties.length || partner.metros.length)
    .map((partner) => ({
      id: partner.accountId ?? partner.id, name: partner.name, states: partner.states,
      counties: partner.counties.map((county) => countyKey(county.state, county.name)),
      metros: partner.metros.flatMap((metro) => (metro.lat != null && metro.lng != null ? [{ lat: metro.lat, lng: metro.lng }] : [])),
      unplaced: partner.metros.some((metro) => metro.lat == null || metro.lng == null),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function readSources(sql: Sql): Promise<SourceNote[]> {
  const rows = await sql`SELECT key, data_date, loaded_at FROM lead_sources ORDER BY key`;
  return rows.map((row) => ({ key: String(row.key), date: String(row.data_date), loadedAt: new Date(row.loaded_at as string).toISOString() }));
}

/** Runs one report on the stored data. Reads only: no outside site is called and HubSpot is not touched. */
export async function runLeadReport(filters: LeadFilters): Promise<LeadReport> {
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const wantsLicense = licenseNeeded(filters.type, filters.state);
  const [places, companyRows, doors, partners, licenseRows, countyRows, sources, pointRows] = await Promise.all([
    readPlaces(sql, filters),
    // Every HubSpot company in the state, customer or not. One with no state is kept, in case its ZIP code matches.
    sql`SELECT id::text AS id, name, address, postal_code, customer_type, lat, lng, state_code FROM accounts
        WHERE organization_id = ${organizationId} AND source = 'hubspot' AND (state_code = ${filters.state} OR state_code IS NULL OR state_code = '')`,
    readDoors(),
    readPartnerAreas(),
    wantsLicense ? sql`SELECT number, address_key, name, type, expires::text AS expires FROM lead_licenses WHERE state = ${filters.state} AND (expires IS NULL OR expires >= ${todayIso()}::date)` : [],
    sql`SELECT fips, name, religion FROM lead_counties WHERE state = ${filters.state} ORDER BY name`,
    readSources(sql),
    // One listing per small square and county, to tell which county a Past Customer is in.
    sql`SELECT DISTINCT ON (cell, county) county, lat, lng FROM lead_places WHERE state = ${filters.state} AND county IS NOT NULL ORDER BY cell, county`,
  ]);
  if (!sources.some((source) => source.key === "places")) throw new Error("The store data has not been loaded yet. An admin has to load it first.");
  if (wantsLicense && !licenseRows.length) throw new Error(`The ${filters.state} license file has not been loaded, so liquor store leads there cannot be checked. An admin can refresh it.`);

  const pins = new Map(doors.map((door) => [door.id, door]));
  const companies: CompanyRow[] = companyRows.map((row) => {
    const pin = pins.get(String(row.id));
    const address = text(row.address);
    return {
      id: String(row.id), name: String(row.name), address, city: cityFromAccountAddress(address), zip: text(row.postal_code), type: text(row.customer_type),
      // The Retailer Map fills a missing pin with its own address match.
      lat: number(row.lat) ?? pin?.lat ?? null, lng: number(row.lng) ?? pin?.lng ?? null, href: companyLocationHref(String(row.id)) ?? "",
      inState: row.state_code === filters.state,
    };
  });
  const licenses = licenseRows.map((row) => ({ key: String(row.address_key), number: String(row.number), type: String(row.type), name: text(row.name) ?? "", expires: text(row.expires) }));
  const customers = doors.filter((door) => !door.past && door.industry === filters.type);
  const zipRows = customers.length ? await sql`SELECT id::text AS id, postal_code FROM accounts WHERE id = ANY(${customers.map((door) => door.id)}::uuid[])` : [];
  const zips = new Map(zipRows.map((row) => [String(row.id), text(row.postal_code)]));
  const coverage = measureCoverage(customers, zips, await readCoverageListings(sql, filters.type, customers, zips), filters.state, wantsLicense ? new LicenseBook(licenses) : undefined);

  return fitReport(buildReport({
    filters, places, companies, doors, partners, coverage, sources, licenses,
    countyPoints: pointRows.map((row) => ({ lat: Number(row.lat), lng: Number(row.lng), countyFips: text(row.county) })),
    counties: countyRows.map((row) => ({ fips: String(row.fips), name: String(row.name), religion: (row.religion as Religion | null) ?? null })),
  }));
}

/** Drops the farthest leads until the report fits in one response. The page says how many of the total it shows. */
export function fitReport(report: LeadReport, most = MAX_REPORT_BYTES): LeadReport {
  let fitted = report;
  // The stores with no license found go first: they are not leads.
  while (fitted.unlicensed?.length && Buffer.byteLength(JSON.stringify(fitted)) > most) {
    fitted = { ...fitted, unlicensed: fitted.unlicensed.slice(0, Math.floor(fitted.unlicensed.length * 0.9)) };
  }
  while (fitted.leads.length && Buffer.byteLength(JSON.stringify(fitted)) > most) {
    fitted = { ...fitted, leads: fitted.leads.slice(0, Math.floor(fitted.leads.length * 0.9)) };
  }
  return fitted;
}

/* ---------- Saved reports ---------- */

export type SavedReport = { id: string; ranAt: string; ranBy: string; filters: LeadFilters; leads: number };

export async function saveLeadReport(report: LeadReport, email: string): Promise<SavedReport> {
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  const organizationId = await leiloOrganizationId(sql);
  const [[row]] = await sql.transaction([
    sql`INSERT INTO lead_reports (organization_id, ran_by, filters, lead_count, result)
        VALUES (${organizationId}, ${email}, ${JSON.stringify(report.filters)}::jsonb, ${report.counts.leads}, ${packJson(report).gzip})
        RETURNING id::text AS id, ran_at, ran_by, filters, lead_count`,
    sql`DELETE FROM lead_reports WHERE organization_id = ${organizationId} AND id NOT IN (
          SELECT id FROM lead_reports WHERE organization_id = ${organizationId} ORDER BY ran_at DESC LIMIT ${MAX_SAVED_REPORTS})`,
  ]);
  return toSaved(row);
}

export async function listLeadReports(sql: Sql): Promise<SavedReport[]> {
  const organizationId = await leiloOrganizationId(sql);
  return (await sql`SELECT id::text AS id, ran_at, ran_by, filters, lead_count FROM lead_reports WHERE organization_id = ${organizationId} ORDER BY ran_at DESC`).map(toSaved);
}

/** The report as it was when it ran. */
export async function openLeadReport(id: string): Promise<{ saved: SavedReport; report: LeadReport } | null> {
  const sql = getSql();
  if (!sql || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const organizationId = await leiloOrganizationId(sql);
  const [row] = await sql`SELECT id::text AS id, ran_at, ran_by, filters, lead_count, result FROM lead_reports WHERE organization_id = ${organizationId} AND id = ${id}::uuid`;
  return row ? { saved: toSaved(row), report: unpackJson<LeadReport>({ gzip: String(row.result) }) } : null;
}

/** Removes one saved report. Its owner or an admin may; the check is in the DELETE itself. */
export async function deleteLeadReport(id: string, email: string, admin: boolean) {
  const sql = getSql();
  if (!sql || !/^[0-9a-f-]{36}$/i.test(id)) return false;
  const organizationId = await leiloOrganizationId(sql);
  const rows = await sql`DELETE FROM lead_reports WHERE organization_id = ${organizationId} AND id = ${id}::uuid AND (ran_by = ${email} OR ${admin}) RETURNING id`;
  return rows.length > 0;
}

function toSaved(row: Row): SavedReport {
  return { id: String(row.id), ranAt: new Date(row.ran_at as string).toISOString(), ranBy: String(row.ran_by), filters: row.filters as LeadFilters, leads: Number(row.lead_count) };
}

