import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { parseDistributorTerritory, stateNameFromCode } from "@/lib/dsd/territory-states";
import { US_STATE_CENTROID } from "@/lib/dsd/us-state-centroids";
import { resolveHubSpotPin } from "@/lib/dsd/hubspot-pin";
import { DSD_PARTNERS } from "@/lib/sources/dsd/partners";
import { loadDsdPartnerStats, partnerCommerce, type PartnerCommerce } from "@/lib/sources/dsd-partner-stats";
import { stableId } from "@/lib/sources/fields";

export type DsdTerritoryCounty = { state: string; name: string };

export type DsdTerritoryMetro = { place: string; hint: string; lat: number | null; lng: number | null };

export type DsdTerritoryPartner = {
  id: string;
  name: string;
  address: string | null;
  region: string | null;
  industryType: string | null;
  customerType: string | null;
  orderingMethod: string | null;
  territory: string | null;
  states: string[];
  counties: DsdTerritoryCounty[];
  metros: DsdTerritoryMetro[];
  lat: number;
  lng: number;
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
  "Mainline Distributor",
  "Regional Distributor",
  "Independent Distributor",
  "Smoke Shop Cash and Carry/Distributor",
] as const;

export function isDsdMapIndustry(value: string | null | undefined) {
  const key = value?.trim().toLowerCase() ?? "";
  return DSD_MAP_INDUSTRY_TYPES.some((item) => item.toLowerCase() === key);
}

const PARTNER_COLORS = [
  "#57c3ee",
  "#84cc16",
  "#f59e0b",
  "#a855f7",
  "#f43f5e",
  "#14b8a6",
  "#6366f1",
  "#0ea5e9",
  "#eab308",
  "#ec4899",
];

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
      await loadDsdPartnerStats(sql, organizationId, new Date().toISOString().slice(0, 10)),
    );
    await fillMetroCenters(partners);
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
      `SELECT name, address, region, industry_type, customer_type, ordering_method, distributor_territory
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

function attachStats(partners: DsdTerritoryPartner[], rows: Awaited<ReturnType<typeof loadDsdPartnerStats>>) {
  return partners.map((partner) => ({ ...partner, stats: partnerCommerce(partner, rows) }));
}

function toPartner(row: Record<string, unknown>, index: number, displayName: string, slug: string | null): DsdTerritoryPartner {
  const address = text(row.address) || null;
  const region = text(row.region) || null;
  const territory = text(row.distributor_territory).trim();
  const parsed = territory ? parseDistributorTerritory(territory) : { states: [], counties: [], metros: [] };
  const pinState = (parsed.states.length > 10 ? null : parsed.states[0]) ?? parsed.counties[0]?.state ?? null;
  const centroid = pinState ? US_STATE_CENTROID[pinState] : null;
  const located = resolveHubSpotPin({ name: displayName, address, region });
  return {
    id: stableId(["dsd-map", slug ?? displayName]),
    name: displayName,
    address,
    region,
    industryType: text(row.industry_type) || null,
    customerType: text(row.customer_type) || null,
    orderingMethod: text(row.ordering_method) || null,
    territory: territory || null,
    states: parsed.states,
    counties: parsed.counties,
    metros: parsed.metros.map((metro) => ({ place: metro.place, hint: metro.hint, lat: null, lng: null })),
    lat: centroid?.[0] ?? located.lat,
    lng: centroid?.[1] ?? located.lng,
    color: PARTNER_COLORS[index % PARTNER_COLORS.length],
    slug,
    pinKind: territory ? "territory" : "local",
    approximate: centroid ? false : located.approximate,
    city: located.city,
    industryWarning: false,
    stats: { ytdRevenue: 0, skuCount: 0, activeAccounts: 0 },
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
  const raw = partner.territory?.trim() ?? "";
  const territory = raw || "Serves the area around this location. No HubSpot territory.";
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(
    partner.stats.ytdRevenue,
  );
  return `<div class="door-popup door-popup--wide dsd-popup">
    <p class="door-popup-name">${escapeHtml(partner.name)}</p>
    <div class="door-popup-columns">
      <div class="door-popup-col door-popup-col--details">
        <p class="door-commerce-heading">Year to date</p>
        <p class="door-commerce-meta">${escapeHtml(money)} · ${partner.stats.skuCount.toLocaleString()} SKUs · ${partner.stats.activeAccounts.toLocaleString()} active accounts</p>
        <p class="door-commerce-heading door-commerce-heading--skus">Coverage</p>
        <p class="door-line-text">${escapeHtml(coverageLine(partner))}</p>
      </div>
      <div class="door-popup-col door-popup-col--commerce">
        <p class="door-commerce-heading">${raw ? "Distributor territory" : "Local distributor"}</p>
        <p class="dsd-territory-body">${escapeHtml(territory)}${partner.approximate ? " Pin is approximate." : ""}</p>
      </div>
    </div>
  </div>`;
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

const placeCache = new Map<string, Promise<{ lat: number; lng: number } | null>>();

/** Fill metro circle centers. A failed lookup leaves the pin and the territory text. */
async function fillMetroCenters(partners: DsdTerritoryPartner[]) {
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
        partner.lat = hit.lat;
        partner.lng = hit.lng;
        partner.approximate = false;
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