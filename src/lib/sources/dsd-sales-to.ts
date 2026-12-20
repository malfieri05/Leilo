import { DSD_PARTNERS, normalizePartnerName, partnerLabel } from "@/lib/sources/dsd/partners";
import { matchSalesToShipTo } from "@/lib/sources/sales-to-registry";

/** Company name on a DSD sales-to invoice, mapped onto the partner slug used by the page filter. */
export function salesToPartnerIdentity(company: string) {
  const name = company.trim();
  const alias = normalizePartnerName(name);
  if (alias && DSD_PARTNERS.some((item) => item.slug === alias)) {
    return { id: alias, label: partnerLabel(alias) };
  }
  const matched = matchSalesToShipTo(name, null);
  if (matched?.orderingMethod === "DSD") {
    const fromLabel = normalizePartnerName(matched.matchedLabel);
    const id = DSD_PARTNERS.some((item) => item.slug === fromLabel) ? fromLabel : matched.partnerSlug;
    const known = partnerLabel(id);
    return { id, label: known === id ? matched.matchedLabel : known };
  }
  return { id: alias || "unassigned", label: name || "Unassigned" };
}
