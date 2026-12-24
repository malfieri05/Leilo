import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { parseDistributorTerritory, stateNameFromCode } from "@/lib/dsd/territory-states";
import { cityFromAccountAddress } from "@/lib/sources/sales-overview-model";
import { geocodeHubSpotPin, hubspotPinQuery } from "@/lib/dsd/hubspot-pin";
import { DSD_PARTNERS } from "@/lib/sources/dsd/partners";
import { loadDsdPartnerStats, partnerCommerce, type PartnerCommerce } from "@/lib/sources/dsd-partner-stats";
import { stableId } from "@/lib/sources/fields";
import { assignPartnerColors, PARTNER_COLORS } from "@/lib/dsd/partner-colors";

export type DsdTerritoryCounty = { state: string; name: string };

export type DsdTerritoryMetro = { place: string; hint: string; lat: number | null; lng: number | null };

export type DsdTerritoryPartner = {
  id: string;
  accountId: string | null;
  name: string;
  address: string | null;
  postalCode: string | null;
  region: string | null;
  geocodeQuery: string | null;
  industryType: string | null;
  customerType: string | null;
  orderingMethod: string | null;
  territory: string | null;
  states: string[];
  counties: DsdTerritoryCounty[];
  metros: DsdTerritoryMetro[];
  lat: number | null;
  lng: number | null;
  color: string;
  slug: string | null;
  pinKind: "territory" | "local";
  approximate: boolean;
  city: string | null;
  industryWarning: boolean;
  stats: PartnerCommerce;
};

export type DsdTerritoryMapBundle =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      partners: DsdTerritoryPartner[];
      stateCoverage: Record<string, string[]>;
      hubspotSyncedAt: string | null;
    };

/** HubSpot Industry Types that belong on the DSD distributor map. */
export const DSD_MAP_INDUSTRY_TYPES = [
  "Regional Distributor",
  "Independent Distributor",
  "Smoke Shop Cash and Carry/Distributor",
] as const;

export function isDsdMapIndustry(value: string | null | undefined) {
  const key = value?.trim().toLowerCase() ?? "";
  return DSD_MAP_INDUSTRY_TYPES.some((item) => item.toLowerCase() === key);
}

export async function loadDsdTerritoryMap(): Promise<DsdTerritoryMapBundle> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const [hubspotRows, syncedAt] = await Promise.all([
      listHubspotAccounts(sql, organizationId),
      hubspotSyncTime(sql, organizationId),
    ]);
    const partners = attachStats(
      buildDsdMapPartners(hubspotRows),
      await loadDsdPartnerStats(sql, organizationId),
    );
    await fillAddressPins(sql, partners);
    await fillMetroCenters(partners);
    // After the pins and metro centers are known, so nearby partners get different colors.
    const colors = assignPartnerColors(partners);
    for (const partner of partners) partner.color = colors.get(partner.id) ?? partner.color;
    const stateCoverage: Record<string, string[]> = {};
    for (const partner of partners) {
      for (const code of partner.states) {
        const list = stateCoverage[code] ?? [];
        list.push(partner.name);
        stateCoverage[code] = list;
      }
    }
    return { state: "ready", partners, stateCoverage, hubspotSyncedAt: syncedAt };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function listHubspotAccounts(sql: Sql, organizationId: string) {
  return asRows(
    await sql.query(
      `SELECT id::text AS id, name, address, region, postal_code, lat, lng, geocode_query,
              industry_type, customer_type, ordering_method, distributor_territory
       FROM accounts
       WHERE organization_id = $1
         AND source = 'hubspot'
       ORDER BY name`,
      [organizationId],
    ),
  );
}

export function buildDsdMapPartners(rows: Record<string, unknown>[]) {
  const partners: DsdTerritoryPartner[] = [];
  for (const row of rows) {
    const name = text(row.name);
    if (!name || !isDsdMapIndustry(text(row.industry_type)) || !isActiveDistributor(row.customer_type)) continue;
    partners.push(toPartner(row, partners.length, name, slugForPartner(name)));
  }
  return partners;
}

function isActiveDistributor(value: unknown) {
  return text(value).trim().toLowerCase().replace(/\s+/g, " ") === "active distributor";
}

function attachStats(partners: DsdTerritoryPartner[], stats: Awaited<ReturnType<typeof loadDsdPartnerStats>>) {
  return partners.map((partner) => ({ ...partner, stats: partnerCommerce(partner, stats) }));
}

function toPartner(row: Record<string, unknown>, index: number, displayName: string, slug: string | null): DsdTerritoryPartner {
  const address = text(row.address) || null;
  const postalCode = text(row.postal_code) || null;
  const region = text(row.region) || null;
  const territory = text(row.distributor_territory).trim();
  const parsed = territory ? parseDistributorTerritory(territory) : { states: [], counties: [], metros: [] };
  const query = hubspotPinQuery({ address, region, postalCode });
  const storedLat = finite(row.lat);
  const storedLng = finite(row.lng);
  const cached = Boolean(query && text(row.geocode_query) === query && storedLat != null && storedLng != null);
  return {
    id: stableId(["dsd-map", slug ?? displayName]),
    accountId: text(row.id) || null,
    name: displayName,
    address,
    postalCode,
    region,
    geocodeQuery: query,
    industryType: text(row.industry_type) || null,
    customerType: text(row.customer_type) || null,
    orderingMethod: text(row.ordering_method) || null,
    territory: territory || null,
    states: parsed.states,
    counties: parsed.counties,
    metros: parsed.metros.map((metro) => ({ place: metro.place, hint: metro.hint, lat: null, lng: null })),
    lat: cached ? storedLat : null,
    lng: cached ? storedLng : null,
    color: PARTNER_COLORS[index % PARTNER_COLORS.length],
    slug,
    pinKind: territory ? "territory" : "local",
    approximate: !cached,
    city: cityFromAccountAddress(address),
    industryWarning: false,
    stats: { salesTo: 0, salesThrough: 0, accountCount: 0, skus: [], onboardingDate: null },
  };
}

function slugForPartner(name: string) {
  const lower = name.toLowerCase();
  for (const partner of DSD_PARTNERS) {
    if (lower.includes(partner.label.toLowerCase())) return partner.slug;
    if (lower.includes(partner.slug.replace(/-/g, " "))) return partner.slug;
  }
  return null;
}

async function hubspotSyncTime(sql: Sql, organizationId: string) {
  const rows = asRows(
    await sql.query(
      `SELECT MAX(r.finished_at) AS finished_at
       FROM sync_runs r
       JOIN source_connections c ON c.id = r.connection_id
       WHERE c.organization_id = $1
         AND c.source = 'hubspot'
         AND r.status = 'ok'`,
      [organizationId],
    ),
  );
  const value = rows[0]?.finished_at;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) return value;
  return null;
}

export function dsdPartnerPopupHtml(partner: DsdTerritoryPartner) {
  const skuRows = partner.stats.skus
    .map((sku) => `<div class="door-sku-row"><span class="door-sku-label">${escapeHtml(sku)}</span></div>`)
    .join("");
  const industry = partner.industryType?.trim() || "No industry type";
  const onboarded = partner.stats.onboardingDate ? formatDay(partner.stats.onboardingDate) : "No paid order yet";
  return `<div class="door-popup dsd-popup">
    <p class="door-popup-name">${escapeHtml(partner.name)}</p>
    <div class="door-popup-columns">
      <div class="door-popup-col door-popup-col--details">
        <p class="door-commerce-heading">Industry type</p>
        <p class="door-commerce-value">${escapeHtml(industry)}</p>
        <p class="door-commerce-heading door-commerce-heading--skus">Sales to</p>
        <p class="door-commerce-total">${escapeHtml(money(partner.stats.salesTo))}</p>
        <p class="door-commerce-heading door-commerce-heading--skus">Sales through</p>
        <p class="door-commerce-total">${escapeHtml(money(partner.stats.salesThrough))}</p>
        <p class="door-commerce-heading door-commerce-heading--skus">Locations served (all time)</p>
        <p class="door-commerce-value">${partner.stats.accountCount.toLocaleString()}</p>
        <p class="door-commerce-heading door-commerce-heading--skus">First order date</p>
        <p class="door-commerce-value">${escapeHtml(onboarded)}</p>
      </div>
      <div class="door-popup-col door-popup-col--commerce">
        <p class="door-commerce-heading">SKUs carried</p>
        <div class="door-sku-list">${
          skuRows || `<p class="door-commerce-empty">No SKU lines yet.</p>`
        }</div>
      </div>
    </div>
    ${
      partner.accountId
        ? `<a class="dsd-popup-link" href="/distributors/${encodeURIComponent(partner.accountId)}">View distributor</a>`
        : ""
    }
  </div>`;
}

function formatDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function coverageLine(partner: DsdTerritoryPartner) {
  if (partner.states.length) return partner.states.map((code) => stateNameFromCode(code)).join(", ");
  if (partner.counties.length) return partner.counties.map((county) => `${county.name} County, ${county.state}`).join(", ");
  if (partner.metros.length) return partner.metros.map((metro) => `Greater ${metro.place} Area`).join(", ");
  return [partner.city, partner.region].filter(Boolean).join(", ") || "Approximate pin";
}

function cityMatchesPlace(city: string | null, place: string) {
  if (!city) return false;
  const norm = (value: string) => value.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  return norm(city) === norm(place);
}

/** Street pin from the Census geocoder. Never falls back to a state centroid. */
async function fillAddressPins(sql: Sql, partners: DsdTerritoryPartner[]) {
  for (const partner of partners) {
    if (!partner.geocodeQuery) continue;
    if (partner.lat != null && partner.lng != null && !partner.approximate) continue;
    const hit = await geocodeHubSpotPin({
      address: partner.address,
      region: partner.region,
      postalCode: partner.postalCode,
    });
    if (!hit) continue;
    partner.lat = hit.lat;
    partner.lng = hit.lng;
    partner.approximate = false;
    if (!partner.accountId) continue;
    await sql.query(`UPDATE accounts SET lat = $1, lng = $2, geocode_query = $3 WHERE id = $4::uuid`, [
      hit.lat,
      hit.lng,
      partner.geocodeQuery,
      partner.accountId,
    ]);
  }
}

const placeCache = new Map<string, Promise<{ lat: number; lng: number } | null>>();

/** Fill metro circle centers. A failed lookup leaves the pin and the territory text. */
export async function fillMetroCenters(partners: Pick<DsdTerritoryPartner, "metros" | "city" | "region">[]) {
  await Promise.all(
    partners.flatMap((partner) =>
      partner.metros.map(async (metro) => {
        const query = cityMatchesPlace(partner.city, metro.place)
          ? [partner.city, partner.region, "USA"].filter(Boolean).join(", ")
          : `${metro.hint}, USA`;
        const hit = await lookupPlace(query);
        if (!hit) return;
        metro.lat = hit.lat;
        metro.lng = hit.lng;
      }),
    ),
  );
}

function lookupPlace(query: string) {
  let pending = placeCache.get(query);
  if (!pending) {
    pending = fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(query)}`,
      {
        headers: { Accept: "application/json", "User-Agent": "LeiloARK/1.0 (distributor territory map)" },
        signal: AbortSignal.timeout(4000),
      },
    )
      .then(async (response) => {
        if (!response.ok) return null;
        const rows = (await response.json()) as { lat?: string; lon?: string }[];
        const lat = Number(rows[0]?.lat);
        const lng = Number(rows[0]?.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return { lat, lng };
      })
      .catch(() => null);
    placeCache.set(query, pending);
  }
  return pending;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}

function finite(value: unknown) {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}