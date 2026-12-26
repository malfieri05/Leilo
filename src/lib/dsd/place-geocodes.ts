import type { Sql } from "@/lib/db";
import { parseDistributorTerritory } from "@/lib/dsd/territory-states";
import { geocodeHubSpotPin, hubspotPinQuery } from "@/lib/dsd/hubspot-pin";
import { isDsdMapIndustry } from "@/lib/dsd-territory-map-model";
import { cityFromAccountAddress } from "@/lib/sources/sales-overview-model";

/**
 * Map points from outside geocoders (Census for street pins, OpenStreetMap for metro circle centers), looked up after a
 * sync or deploy and stored, so no page load ever calls an outside service. Pages read `place_geocodes` (metro centers)
 * and `accounts.lat/lng` (street pins). A place a page needs that is not stored yet is saved as pending, and the next
 * refresh looks it up; until then the page shows the territory text without that circle, as it did when a lookup failed.
 */

type Point = { lat: number; lng: number };

/** Lookups that found nothing are tried again after this long. */
const RETRY_MISS_DAYS = 7;
/** OpenStreetMap's usage policy allows one request a second: one lookup at a time, this far apart. */
const PLACE_SPACING_MS = 1_100;

/** The search text for a metro circle's center: the partner's own city when the metro is that city, else its hint. */
export function metroQuery(metro: { place: string; hint: string }, city: string | null, region: string | null) {
  return cityMatchesPlace(city, metro.place) ? [city, region, "USA"].filter(Boolean).join(", ") : `${metro.hint}, USA`;
}

function cityMatchesPlace(city: string | null, place: string) {
  if (!city) return false;
  const norm = (value: string) => value.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  return norm(city) === norm(place);
}

/** Fills metro centers from the stored lookups. Places not stored yet are saved as pending for the next refresh. */
export async function fillMetroCentersFromStore(
  sql: Sql,
  partners: { metros: { place: string; hint: string; lat: number | null; lng: number | null }[]; city: string | null; region: string | null }[],
) {
  const wanted = partners.flatMap((partner) =>
    partner.metros.map((metro) => ({ metro, query: metroQuery(metro, partner.city, partner.region) })),
  );
  if (!wanted.length) return;
  const queries = [...new Set(wanted.map((item) => item.query))];
  const rows = (await sql.query(`SELECT query, lat, lng FROM place_geocodes WHERE query = ANY($1::text[])`, [
    queries,
  ])) as { query: string; lat: number | null; lng: number | null }[];
  const found = new Map(rows.map((row) => [row.query, row]));
  for (const { metro, query } of wanted) {
    const row = found.get(query);
    if (row?.lat == null || row.lng == null) continue;
    metro.lat = Number(row.lat);
    metro.lng = Number(row.lng);
  }
  const missing = queries.filter((query) => !found.has(query));
  if (missing.length) {
    await sql.query(
      `INSERT INTO place_geocodes (query) SELECT unnest($1::text[]) ON CONFLICT (query) DO NOTHING`,
      [missing],
    );
  }
}

/**
 * Looks up what the DSD map and distributor pages need and stores it: street pins for HubSpot distributors whose
 * address changed (Census), and metro centers for every territory plus any place a page saved as pending
 * (OpenStreetMap). Runs after syncs and deploys, before the pages are loaded. Returns how many lookups it made.
 */
export async function refreshPlaceGeocodes(sql: Sql, organizationId: string, deadline: number) {
  const accounts = (await sql.query(
    `SELECT id::text AS id, address, region, postal_code, state_code, lat, lng, geocode_query, industry_type,
            customer_type, distributor_territory
     FROM accounts
     WHERE organization_id = $1 AND source = 'hubspot'
       AND (NULLIF(btrim(distributor_territory), '') IS NOT NULL OR industry_type IS NOT NULL)`,
    [organizationId],
  )) as Record<string, unknown>[];

  const queries = new Set<string>();
  for (const row of accounts) {
    const territory = text(row.distributor_territory).trim();
    if (!territory) continue;
    const city = cityFromAccountAddress(text(row.address) || null);
    for (const metro of parseDistributorTerritory(territory).metros) {
      // The DSD map passes the HubSpot region, the distributor page the state code.
      queries.add(metroQuery(metro, city, text(row.region) || null));
      queries.add(metroQuery(metro, city, text(row.state_code) || null));
    }
  }
  if (queries.size) {
    await sql.query(`INSERT INTO place_geocodes (query) SELECT unnest($1::text[]) ON CONFLICT (query) DO NOTHING`, [
      [...queries],
    ]);
  }
  let lookups = 0;
  // Street pins first: few, only for distributors on the DSD map whose address changed since the stored pin (as the map
  // did), so a backlog of metro lookups cannot hold them back.
  for (const row of accounts) {
    if (Date.now() > deadline) break;
    if (!isDsdMapIndustry(text(row.industry_type)) || !isActiveDistributor(row.customer_type)) continue;
    const address = text(row.address) || null;
    const region = text(row.region) || null;
    const postalCode = text(row.postal_code) || null;
    const query = hubspotPinQuery({ address, region, postalCode });
    if (!query) continue;
    const stored = text(row.geocode_query) === query && finite(row.lat) != null && finite(row.lng) != null;
    if (stored) continue;
    const hit = await geocodeHubSpotPin({ address, region, postalCode });
    lookups += 1;
    if (!hit) continue;
    await sql.query(`UPDATE accounts SET lat = $1, lng = $2, geocode_query = $3 WHERE id = $4::uuid`, [
      hit.lat,
      hit.lng,
      query,
      text(row.id),
    ]);
  }

  const due = (await sql.query(
    `SELECT query FROM place_geocodes
     WHERE checked_at IS NULL OR (lat IS NULL AND checked_at < now() - make_interval(days => ${RETRY_MISS_DAYS}))
     ORDER BY query`,
  )) as { query: string }[];
  const work = due.map((row) => row.query);
  for (const [index, query] of work.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, PLACE_SPACING_MS));
    if (Date.now() > deadline) break;
    const hit = await lookupPlace(query);
    lookups += 1;
    // A network failure (undefined) is not saved, so the next refresh tries again.
    if (hit === undefined) continue;
    await sql.query(`UPDATE place_geocodes SET lat = $2, lng = $3, checked_at = now() WHERE query = $1`, [
      query,
      hit?.lat ?? null,
      hit?.lng ?? null,
    ]);
  }

  return lookups;
}

/** A point, null when OpenStreetMap found nothing, undefined when the lookup failed (tried again next time). */
async function lookupPlace(query: string): Promise<Point | null | undefined> {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(query)}`,
      {
        headers: { Accept: "application/json", "User-Agent": "LeiloARK/1.0 (distributor territory map)" },
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!response.ok) return undefined;
    const rows = (await response.json()) as { lat?: string; lon?: string }[];
    const lat = Number(rows[0]?.lat);
    const lng = Number(rows[0]?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  } catch {
    return undefined;
  }
}

function isActiveDistributor(value: unknown) {
  return text(value).trim().toLowerCase().replace(/\s+/g, " ") === "active distributor";
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}

function finite(value: unknown) {
  if (value == null) return null;
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}
