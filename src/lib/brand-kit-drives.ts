export type BrandKitDriveLink = {
  id: string;
  title: string;
  description: string;
  url: string | null;
  kind: "folder" | "file" | "sheet" | "canva";
  disabled?: boolean;
};

const DEFAULTS = {
  sellSheetsFolder: "1S1I-XaC-2C3XonaqXBBmhGWJrsp9nUow",
  brandKit2026Folder: "1QkXLDhFQZ_IuHAbAxcFUff4ZgCVQvgFb",
  coaFolder: "14Jj1-xaOmsBGo4_BBGrstM9w5w2vahQf",
  masterProductListSheet: "1CacmHR6cbRMVikps8fAKpsRNvzoXzoGc",
  distributorSummarySheet: "1vrNYuOLVu6pjyX0YWzEolzDTnLJUZa7pjxfGkTThJSU",
  distributorSummaryGid: "1406444696",
  canvaBtbFolderUrl: "https://www.canva.com/folder/FAFNjZ-WKgo",
} as const;

function driveFolderUrl(id: string) {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(id.trim())}`;
}

function sheetEditUrl(id: string, gid?: string) {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id.trim())}/edit`;
  const tab = gid?.trim();
  return tab ? `${base}?gid=${encodeURIComponent(tab)}#gid=${encodeURIComponent(tab)}` : base;
}

function envId(key: string, fallback: string) {
  return process.env[key]?.trim() || fallback;
}

/** External Drive / Canva shelves for Sales Assets (links only, not ingested). */
export function brandKitDriveLinks(): BrandKitDriveLink[] {
  const canvaFolderUrl = process.env.CANVA_BTB_FOLDER_URL?.trim() || DEFAULTS.canvaBtbFolderUrl;
  const sellSheetsId = envId("GOOGLE_DRIVE_SELL_SHEETS_ID", DEFAULTS.sellSheetsFolder);
  const brandKitId = envId("GOOGLE_DRIVE_BRAND_KIT_2026_ID", DEFAULTS.brandKit2026Folder);
  const marketingId = envId("GOOGLE_DRIVE_MARKETING_MATERIALS_ID", sellSheetsId);
  const coaId = envId("GOOGLE_DRIVE_COA_FOLDER_ID", DEFAULTS.coaFolder);
  const masterListId = envId("GOOGLE_SHEET_MASTER_PRODUCT_LIST_ID", DEFAULTS.masterProductListSheet);
  const distributorSummaryId = envId("GOOGLE_SHEET_DISTRIBUTOR_SUMMARY_ID", DEFAULTS.distributorSummarySheet);
  const distributorSummaryGid =
    process.env.GOOGLE_SHEET_DISTRIBUTOR_SUMMARY_GID?.trim() || DEFAULTS.distributorSummaryGid;
  const supplementLabelsId = process.env.GOOGLE_DRIVE_SUPPLEMENT_LABELS_ID?.trim() || null;

  return [
    {
      id: "sell-sheets",
      title: "Sell sheets / deliverables",
      description: "Sell sheets, one-pagers, and files for active accounts.",
      url: driveFolderUrl(sellSheetsId),
      kind: "folder",
    },
    {
      id: "brand-kit-2026",
      title: "Leilo brand kit",
      description: "2026 brand kit with logos, guidelines, and artwork for decks and buyer kits.",
      url: driveFolderUrl(brandKitId),
      kind: "folder",
    },
    {
      id: "marketing-materials",
      title: "Marketing materials",
      description:
        marketingId === sellSheetsId
          ? "Marketing templates and collateral. This is the same Drive folder as Sell sheets / deliverables until the folders are split."
          : "Marketing templates and collateral for campaigns and retail support.",
      url: driveFolderUrl(marketingId),
      kind: "folder",
    },
    {
      id: "coas",
      title: "COAs",
      description: "Certificates of analysis and lab documentation for buyer and compliance requests.",
      url: driveFolderUrl(coaId),
      kind: "folder",
    },
    {
      id: "master-product-list",
      title: "Master product list",
      description: "SKU, pack, and pricing sheet for sales and operations.",
      url: sheetEditUrl(masterListId),
      kind: "sheet",
    },
    {
      id: "distributor-summary",
      title: "Distributor summary",
      description:
        "Distributor and DSD partners: contract status, territory, pricing, promo split, sampling, and payment terms.",
      url: sheetEditUrl(distributorSummaryId, distributorSummaryGid),
      kind: "sheet",
    },
    {
      id: "supplement-labels",
      title: "Supplement labels",
      description:
        "Label art and regulatory copy for cans and supplement facts. Set GOOGLE_DRIVE_SUPPLEMENT_LABELS_ID to turn this link on.",
      url: supplementLabelsId ? driveFolderUrl(supplementLabelsId) : null,
      kind: "folder",
      disabled: !supplementLabelsId,
    },
    {
      id: "canva-folder",
      title: "Canva folder",
      description: "B2B deck templates in the shared Canva folder.",
      url: canvaFolderUrl,
      kind: "canva",
    },
  ];
}