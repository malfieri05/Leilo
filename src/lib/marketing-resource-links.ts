export type MarketingResourceLink = {
  id: string;
  title: string;
  description: string;
  url: string;
  kind: "folder" | "sheet";
};

const DEFAULTS = {
  promotionFormsSheet: "1F0piXynthJV67HN2QJ8mBbMtiAbd7Rkf",
  samplingDemosFolder: "1C8Yhrw2rag4_lAv91711gY6Q8sFbbaNr",
  dsdPromotionTemplateSheet: "16dRZOBOvYWqG2mk3OtoHByBQ8RbQ3iVE4qAwsdIfJf4",
  dsdPromotionTemplateGid: "1848770286",
} as const;

function driveFolderUrl(id: string) {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(id.trim())}`;
}

function sheetEditUrl(id: string, gid?: string) {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id.trim())}/edit`;
  const tab = (gid ?? process.env.GOOGLE_SHEET_PROMOTION_FORMS_GID)?.trim();
  return tab ? `${base}?gid=${encodeURIComponent(tab)}#gid=${encodeURIComponent(tab)}` : base;
}

function envId(key: string, fallback: string) {
  return process.env[key]?.trim() || fallback;
}

/** Hand-off links at the top of the Promo Calendar page. */
export function marketingResourceLinks(): MarketingResourceLink[] {
  const formsId = envId("GOOGLE_SHEET_PROMOTION_FORMS_ID", DEFAULTS.promotionFormsSheet);
  const samplingId = envId("GOOGLE_DRIVE_SAMPLING_DEMOS_ID", DEFAULTS.samplingDemosFolder);
  const dsdTemplateId = envId("GOOGLE_SHEET_DSD_PROMOTION_TEMPLATE_ID", DEFAULTS.dsdPromotionTemplateSheet);
  const dsdTemplateGid = envId("GOOGLE_SHEET_DSD_PROMOTION_TEMPLATE_GID", DEFAULTS.dsdPromotionTemplateGid);

  return [
    {
      id: "promotion-forms",
      title: "Promotion forms",
      description: "Template workbook for submitting and tracking distributor promotions.",
      url: sheetEditUrl(formsId, "1184437962"),
      kind: "sheet",
    },
    {
      id: "dsd-promotion-template",
      title: "DSD Promotion Template",
      description: "Template workbook for DSD distributor promotions.",
      url: sheetEditUrl(dsdTemplateId, dsdTemplateGid),
      kind: "sheet",
    },
    {
      id: "sampling-demos",
      title: "Sampling / demos",
      description: "Sampling plans, demo assets, and field event files for retail activations.",
      url: driveFolderUrl(samplingId),
      kind: "folder",
    },
  ];
}