import { blankToNull } from "@/lib/sources/fields";

/** Optional HubSpot company properties. A 400 drops these before core fields. */
export const HUBSPOT_COMPANY_HIERARCHY_PROPERTIES = [
  "hs_parent_company_id",
  "zip",
  "kehe_internal_company_name",
  "unfi_internal_company_name",
] as const;

export type HubSpotCompanyHierarchy = {
  parentExternalId?: string | null;
  postalCode?: string | null;
  chainName?: string | null;
};

/** Parent, ZIP, and chain name from a company payload. Omitted keys were not requested. */
export function hubspotCompanyHierarchy(
  companyId: string,
  properties: Record<string, string | null | undefined>,
  requested: ReadonlySet<string>,
): HubSpotCompanyHierarchy {
  const fields: HubSpotCompanyHierarchy = {};
  if (requested.has("hs_parent_company_id")) {
    const parentId = blankToNull(properties.hs_parent_company_id);
    fields.parentExternalId = parentId && parentId !== companyId ? parentId : null;
  }
  if (requested.has("zip")) {
    fields.postalCode = blankToNull(properties.zip);
  }
  const keheRequested = requested.has("kehe_internal_company_name");
  const unfiRequested = requested.has("unfi_internal_company_name");
  if (keheRequested || unfiRequested) {
    const kehe = keheRequested ? blankToNull(properties.kehe_internal_company_name) : null;
    const unfi = unfiRequested ? blankToNull(properties.unfi_internal_company_name) : null;
    fields.chainName = kehe ?? unfi;
  }
  return fields;
}
