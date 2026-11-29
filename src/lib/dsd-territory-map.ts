import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { statesFromTerritory, stateNameFromCode } from "@/lib/dsd/territory-states";
import { US_STATE_CENTROID } from "@/lib/dsd/us-state-centroids";
import { resolveHubSpotPin } from "@/lib/dsd/hubspot-pin";
import { seedTerritoryForName } from "@/lib/dsd/territory-seeds";
import { DSD_PARTNERS } from "@/lib/sources/dsd/partners";
import { loadDsdPartnerStats, partnerCommerce, type PartnerCommerce } from "@/lib/sources/dsd-partner-stats";
import { stableId } from "@/lib/sources/fields";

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
  "Independent Distributor",
  "Regional Distributor",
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
    const partners = attachStats(buildDsdMapPartners(hubspotRows), await loadDsdPartnerStats(sql, organizationId, new Date().toISOString().slice(0, 10)));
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
  const used = new Set<string>();
  const partners: DsdTerritoryPartner[] = [];

  DSD_PARTNERS.forEach((canon, index) => {
    const match =
      rows.find((row) => nameMatchesPartner(text(row.name), canon.label, canon.slug)) ??
      rows.find((row) => slugForPartner(text(row.name)) === canon.slug);
    const industry = match ? text(match.industry_type) : "";
    if (industry && !isDsdMapIndustry(industry)) return;
    const name = match ? text(match.name) : canon.label;
    used.add(name.toLowerCase());
    partners.push(toPartner(match ?? { name: canon.label }, partners.length || index, name, canon.slug, "territory", !industry));
  });

  for (const row of rows) {
    const name = text(row.name);
    if (!name || used.has(name.toLowerCase())) continue;
    if (!isDsdMapIndustry(text(row.industry_type))) continue;
    used.add(name.toLowerCase());
    partners.push(toPartner(row, partners.length, name, slugForPartner(name), "local", false));
  }

  return partners;
}

function attachStats(partners: DsdTerritoryPartner[], rows: Awaited<ReturnType<typeof loadDsdPartnerStats>>) {
  return partners.map((partner) => ({ ...partner, stats: partnerCommerce(partner, rows) }));
}

function toPartner(
  row: Record<string, unknown> | { name: string },
  index: number,
  displayName: string,
  slug: string | null,
  pinKind: "territory" | "local",
  industryWarning: boolean,
): DsdTerritoryPartner {
  const address = "address" in row ? text(row.address) || null : null;
  const region = "region" in row ? text(row.region) || null : null;
  const territory =
    pinKind === "local"
      ? ""
      : text("distributor_territory" in row ? row.distributor_territory : "") ||
        seedTerritoryForName(displayName) ||
        (slug ? seedTerritoryForName(slug.replace(/-/g, " ")) : null) ||
        (slug ? seedTerritoryForName(slug) : null);
  const states = pinKind === "local" ? [] : statesFromTerritory(territory, region);
  const primary = states[0] ?? region ?? "TX";
  const code = primary.length === 2 ? primary.toUpperCase() : primary;
  const centroid = US_STATE_CENTROID[code] ?? US_STATE_CENTROID.TX;
  const localPin = pinKind === "local" ? resolveHubSpotPin({ name: displayName, address, region }) : null;
  return {
    id: stableId(["dsd-map", slug ?? displayName]),
    name: displayName,
    address,
    region,
    industryType: "industry_type" in row ? text(row.industry_type) || null : null,
    customerType: "customer_type" in row ? text(row.customer_type) || null : null,
    orderingMethod: "ordering_method" in row ? text(row.ordering_method) || null : null,
    territory: territory || null,
    states,
    lat: localPin?.lat ?? centroid[0],
    lng: localPin?.lng ?? centroid[1],
    color: PARTNER_COLORS[index % PARTNER_COLORS.length],
    slug,
    pinKind,
    approximate: Boolean(localPin?.approximate),
    city: localPin?.city ?? null,
    industryWarning,
    stats: { ytdRevenue: 0, skuCount: 0, activeAccounts: 0 },
  };
}

function nameMatchesPartner(accountName: string, label: string, slug: string) {
  const hay = accountName.toLowerCase();
  const needle = label.toLowerCase();
  if (hay.includes(needle)) return true;
  const slugWords = slug.replace(/-/g, " ");
  if (hay.includes(slugWords)) return true;
  return false;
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
  const states = partner.states.map((code) => stateNameFromCode(code)).join(", ") || "—";
  const territory =
    partner.pinKind === "local"
      ? "Serves the area around this location. No HubSpot territory."
      : partner.territory?.trim() || "Territory not filled in HubSpot yet.";
  const place = [partner.city, partner.region].filter(Boolean).join(", ");
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(
    partner.stats.ytdRevenue,
  );
  return `<div class="door-popup door-popup--wide dsd-popup">
    <p class="door-popup-name">${escapeHtml(partner.name)}</p>
    <div class="door-popup-columns">
      <div class="door-popup-col door-popup-col--details">
        <p class="door-commerce-heading">Year to date</p>
        <p class="door-commerce-meta">${escapeHtml(money)} · ${partner.stats.skuCount.toLocaleString()} SKUs · ${partner.stats.activeAccounts.toLocaleString()} active accounts</p>
        <p class="door-commerce-heading door-commerce-heading--skus">${partner.pinKind === "local" ? "Location" : "States"}</p>
        <p class="door-line-text">${escapeHtml(partner.pinKind === "local" ? place || "Approximate pin" : states)}</p>
      </div>
      <div class="door-popup-col door-popup-col--commerce">
        <p class="door-commerce-heading">${partner.pinKind === "local" ? "Local distributor" : "Distributor territory"}</p>
        <p class="dsd-territory-body">${escapeHtml(territory)}${partner.approximate ? " Pin is approximate." : ""}</p>
      </div>
    </div>
  </div>`;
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