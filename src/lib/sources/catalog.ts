import { arkBrainDocConfigured } from "@/lib/sources/ark-brain/doc-config";
import { ltlSheetId } from "@/lib/sources/ltl/sheet-config";
import { spinsSourceConfigured } from "@/lib/sources/spins/spins-connection";

export type SourceKind = "api" | "file" | "hybrid";

export type SourceSpec = {
  source: string;
  name: string;
  method: string;
  kind: SourceKind;
  env: string[];
};

export const sourceCatalog: SourceSpec[] = [
  {
    source: "shopify",
    name: "Shopify",
    method: "Admin API for tracking and sample tags. B2B sales KPIs read HubSpot orders",
    kind: "api",
    env: ["SHOPIFY_SHOP", "SHOPIFY_CLIENT_ID", "SHOPIFY_CLIENT_SECRET"],
  },
  {
    source: "hubspot",
    name: "HubSpot",
    method: "Service key. Companies and orders (#B-, #K-, #DSD-, #U-, RepRally, Faire, and old #FL- and Airgoods numbers) for all sales tabs; contacts and tickets",
    kind: "api",
    env: ["HUBSPOT_ACCESS_TOKEN"],
  },
  {
    source: "zoominfo",
    name: "ZoomInfo",
    method: "GTM API client credentials. Company search for prospect retailers",
    kind: "api",
    env: ["ZOOMINFO_CLIENT_ID", "ZOOMINFO_CLIENT_SECRET"],
  },
  {
    source: "shipstation",
    name: "ShipStation",
    method: "API key and secret. Tracking stays relevant for 21 days after delivery",
    kind: "api",
    env: ["SHIPSTATION_API_KEY", "SHIPSTATION_API_SECRET"],
  },
  {
    source: "google_sheets",
    name: "Google Sheets",
    method: "Service account read for each sheet id in environment variables",
    kind: "api",
    env: ["GOOGLE_SERVICE_ACCOUNT_JSON"],
  },
  {
    source: "ark_brain",
    name: "ARK Brain",
    method: "Google Doc export (Weston's live company knowledge doc)",
    kind: "api",
    env: ["GOOGLE_SERVICE_ACCOUNT_JSON"],
  },
  {
    source: "spins",
    name: "SPINS",
    method:
      "Google Drive folder sync (service account) when wired; optional Data Access API; otherwise file upload",
    kind: "hybrid",
    env: ["GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_DRIVE_SPINS_FOLDER_ID"],
  },
  {
    source: "kehe",
    name: "KEHE",
    method:
      "Stock status from the dated Drive folder (Inventory Stock Status tab); optional Google Sheet fallback. KEHE sales through is HubSpot #K- orders",
    kind: "file",
    env: [],
  },
  {
    source: "unfi",
    name: "UNFI",
    method: "UNFI sales through is HubSpot #U- orders",
    kind: "file",
    env: [],
  },
  {
    source: "dsd",
    name: "DSD partners",
    method: "DSD sales through is HubSpot #DSD- orders. Partner comes from the company dsd_distributor field",
    kind: "hybrid",
    env: [],
  },
  {
    source: "encompass",
    name: "Encompass",
    method: "Partner export until MexCor grants PartnerLink",
    kind: "file",
    env: [],
  },
  {
    source: "sku-pricelist",
    name: "SKU master list",
    method: "CSV export of the B2B master price list",
    kind: "file",
    env: [],
  },
  {
    source: "promo-calendar",
    name: "Promotion calendar (CSV)",
    method: "KEHE and UNFI calendar export when the Google Sheet is not wired",
    kind: "hybrid",
    env: ["GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_SHEET_PROMO_ID"],
  },
];

export const fileSources = sourceCatalog.filter((spec) => spec.kind !== "api");

export function specFor(source: string) {
  return sourceCatalog.find((spec) => spec.source === source) ?? null;
}

export function sourceConfigured(spec: SourceSpec) {
  if (spec.source === "spins") return spinsSourceConfigured();
  if (spec.source === "ark_brain") return arkBrainDocConfigured();
  if (spec.source === "dsd") return true;
  if (spec.env.length === 0) return spec.kind === "file";
  return spec.env.every((key) => Boolean(process.env[key]?.trim()));
}

export function sheetIdsConfigured() {
  const ltl = ltlSheetId();
  return [
    "GOOGLE_SHEET_SKU_ID",
    ...(ltl ? ["GOOGLE_SHEET_LTL_ID"] : []),
    "GOOGLE_SHEET_LOCATOR_ID",
    "GOOGLE_SHEET_PROMO_ID",
    "GOOGLE_SHEET_KEHE_STOCK_ID",
  ].filter((key) => Boolean(process.env[key]?.trim()));
}
