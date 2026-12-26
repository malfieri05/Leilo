import { stateNameFromCode } from "@/lib/dsd/territory-states";
import type { PartnerCommerce } from "@/lib/sources/dsd-partner-stats";

/** DSD map types and the popup and coverage text the map draws. Browser code imports this: no database access here. */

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

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
