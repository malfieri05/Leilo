import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { statesFromTerritory, stateNameFromCode } from "@/lib/dsd/territory-states";
import { US_STATE_CENTROID } from "@/lib/dsd/us-state-centroids";
import { seedTerritoryForName } from "@/lib/dsd/territory-seeds";
import { DSD_PARTNERS } from "@/lib/sources/dsd/partners";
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
    const partners = buildCanonicalPartners(hubspotRows);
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

function buildCanonicalPartners(rows: Record<string, unknown>[]) {
  const used = new Set<string>();
  const partners: DsdTerritoryPartner[] = [];

  DSD_PARTNERS.forEach((canon, index) => {
    const match =
      rows.find((row) => nameMatchesPartner(text(row.name), canon.label, canon.slug)) ??
      rows.find((row) => slugForPartner(text(row.name)) === canon.slug);
    const name = match ? text(match.name) : canon.label;
    used.add(name.toLowerCase());
    partners.push(toPartner(match ?? { name: canon.label }, index, name, canon.slug));
  });

  for (const row of rows) {
    const hubspotTerritory = text(row.distributor_territory);
    if (!hubspotTerritory) continue;
    const name = text(row.name);
    if (!name || used.has(name.toLowerCase())) continue;
  if (!nameMatchesKnownPartner(name) && !isDistributorIndustry(text(row.industry_type))) continue;
    used.add(name.toLowerCase());
    partners.push(toPartner(row, partners.length, name, slugForPartner(name)));
  }

  return partners;
}

function toPartner(
  row: Record<string, unknown> | { name: string },
  index: number,
  displayName: string,
  slug: string | null,
): DsdTerritoryPartner {
  const territory =
    text("distributor_territory" in row ? row.distributor_territory : "") ||
    seedTerritoryForName(displayName) ||
    (slug ? seedTerritoryForName(slug.replace(/-/g, " ")) : null) ||
    (slug ? seedTerritoryForName(slug) : null);
  const region = "region" in row ? text(row.region) || null : null;
  const states = statesFromTerritory(territory, region);
  const primary = states[0] ?? region ?? "TX";
  const code = primary.length === 2 ? primary.toUpperCase() : primary;
  const centroid = US_STATE_CENTROID[code] ?? US_STATE_CENTROID.TX;
  return {
    id: stableId(["dsd-map", slug ?? displayName]),
    name: displayName,
    address: "address" in row ? text(row.address) || null : null,
    region,
    industryType: "industry_type" in row ? text(row.industry_type) || null : null,
    customerType: "customer_type" in row ? text(row.customer_type) || null : null,
    orderingMethod: "ordering_method" in row ? text(row.ordering_method) || null : null,
    territory: territory || null,
    states,
    lat: centroid[0],
    lng: centroid[1],
    color: PARTNER_COLORS[index % PARTNER_COLORS.length],
    slug,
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

function nameMatchesKnownPartner(name: string) {
  return DSD_PARTNERS.some((partner) => nameMatchesPartner(name, partner.label, partner.slug));
}

function isDistributorIndustry(value: string) {
  return /distributor/i.test(value);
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
  const territory = partner.territory?.trim() || "Territory not filled in HubSpot yet.";
  return `<div class="door-popup door-popup--wide dsd-popup">
    <p class="door-popup-name">${escapeHtml(partner.name)}</p>
    <div class="door-popup-columns">
      <div class="door-popup-col door-popup-col--details">
        <p class="door-commerce-heading">HubSpot</p>
        <p class="door-commerce-meta">${escapeHtml(partner.customerType ?? "—")} · ${escapeHtml(partner.orderingMethod ?? "—")}</p>
        <p class="door-commerce-heading door-commerce-heading--skus">States</p>
        <p class="door-line-text">${escapeHtml(states)}</p>
      </div>
      <div class="door-popup-col door-popup-col--commerce">
        <p class="door-commerce-heading">Distributor territory</p>
        <p class="dsd-territory-body">${escapeHtml(territory)}</p>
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