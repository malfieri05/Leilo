export type FinanceResourceLink = {
  id: string;
  title: string;
  description: string;
  url: string | null;
  kind: "sheet" | "integration";
  status: "live" | "planned";
};

const GROCERY_ROI_SHEET_DEFAULT = "1_wNVWhvNu4CdR98y7HpgG-HPtFY5NVJTknBIRtMftDM";

function sheetEditUrl(id: string, gid = "0") {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id.trim())}/edit`;
  const tab = gid.trim();
  return tab ? `${base}?gid=${encodeURIComponent(tab)}#gid=${encodeURIComponent(tab)}` : base;
}

function envId(key: string, fallback: string) {
  return process.env[key]?.trim() || fallback;
}

/** Finance tab shelves — links and planned integrations. */
export function financeResourceLinks(): FinanceResourceLink[] {
  const groceryRoiId = envId("GOOGLE_SHEET_GROCERY_ROI_ID", GROCERY_ROI_SHEET_DEFAULT);
  const groceryGid = process.env.GOOGLE_SHEET_GROCERY_ROI_GID?.trim() || "0";

  return [
    {
      id: "grocery-roi",
      title: "Grocery ROI parameters",
      description:
        "Template for grocery spend. The in-dashboard calculator below mirrors this workbook; open the sheet to edit master assumptions.",
      url: sheetEditUrl(groceryRoiId, groceryGid),
      kind: "sheet",
      status: "live",
    },
    {
      id: "dsd-promo-params",
      title: "DSD promotion parameters",
      description: "Promotion inputs and splits for DSD partners. Nothing wired in ARK yet.",
      url: null,
      kind: "integration",
      status: "planned",
    },
    {
      id: "glimpse-billbacks",
      title: "Glimpse / billbacks",
      description: "Billback workflows and Glimpse exports. Placeholder until finance specs land.",
      url: null,
      kind: "integration",
      status: "planned",
    },
    {
      id: "quickbooks",
      title: "QuickBooks connection",
      description: "QuickBooks Online link for actuals and accruals. Connection UI is not built yet.",
      url: null,
      kind: "integration",
      status: "planned",
    },
  ];
}