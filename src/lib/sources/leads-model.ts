import { productFamily, type ProductFamily } from "@/lib/sources/sales-overview-model";

export type SellableFamily = Extract<ProductFamily, "RTDs/Cans" | "Kava Powders">;

export type CatalogSlot = {
  family: SellableFamily;
  slotKey: string;
  label: string;
  sku: string;
};

/** Cans and drink mixes. Flakes and extract stay off the upsell list. */
export function isUpsellSku(sku: string | null, title: string | null) {
  const family = productFamily(sku, title);
  return family === "RTDs/Cans" || family === "Kava Powders";
}

/** Rank is 1-based. A single-account group is a display-shipper opportunity. */
export function isHighVolume(rank: number, groupSize: number) {
  if (groupSize === 1) return rank === 1;
  if (rank < 1 || groupSize < 1) return false;
  return rank / groupSize <= 0.3;
}

/** Flavor slot for cans or kava powders. Pack size and format words are ignored. */
export function catalogSlot(sku: string, label: string): CatalogSlot | null {
  const family = productFamily(sku, label);
  if (family !== "RTDs/Cans" && family !== "Kava Powders") return null;
  const flavor = flavorToken(sku, label);
  return {
    family,
    slotKey: `${family}:${flavor}`,
    label: label.trim() || sku,
    sku,
  };
}

export function uniqueCatalogSlots(slots: CatalogSlot[]) {
  const byKey = new Map<string, CatalogSlot>();
  for (const slot of slots) {
    if (!byKey.has(slot.slotKey)) byKey.set(slot.slotKey, slot);
  }
  return [...byKey.values()];
}

export function carriedSlotKeys(skus: Iterable<string>, catalogBySku: Map<string, CatalogSlot>) {
  const keys = new Set<string>();
  for (const sku of skus) {
    const slot = catalogBySku.get(sku);
    if (slot) keys.add(slot.slotKey);
  }
  return keys;
}

/** High-volume accounts that already carry cans or powders, and those missing part of a family. */
export function assortmentFit(carried: Set<string>, catalog: CatalogSlot[]) {
  const families: SellableFamily[] = ["RTDs/Cans", "Kava Powders"];
  const lines: string[] = [];
  let carriesAny = false;
  let partial = false;
  const missing: string[] = [];
  for (const family of families) {
    const slots = uniqueCatalogSlots(catalog.filter((slot) => slot.family === family));
    if (slots.length === 0) continue;
    const have = slots.filter((slot) => carried.has(slot.slotKey));
    if (have.length > 0) carriesAny = true;
    if (have.length > 0 && have.length < slots.length) {
      partial = true;
      for (const slot of slots) {
        if (!carried.has(slot.slotKey)) missing.push(slot.label);
      }
    }
    const short = family === "RTDs/Cans" ? "Cans" : "Powders";
    lines.push(`${short} ${have.length}/${slots.length}`);
  }
  return { carriesAny, partial, coverage: lines.join(" · "), missing };
}

function flavorToken(sku: string, label: string) {
  const source = (label || sku).toLowerCase();
  const cleaned = source
    .replace(/\b\d+\s*(oz|pk|pack|packs|ct)\b/g, " ")
    .replace(/\b(can|cans|carton|cartons|rtd|stick|sticks|sampler|drink|mix|kava|powder|powders)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (cleaned) return cleaned;
  return sku.split("-").filter(Boolean).pop()?.toLowerCase() || sku.toLowerCase();
}

/** Equal revenue shares a rank. The next lower revenue takes the following place number. */
export function competitionRanks(revenues: number[]) {
  const ranks: number[] = [];
  let rank = 1;
  for (let index = 0; index < revenues.length; index += 1) {
    if (index > 0 && revenues[index] < revenues[index - 1]) rank = index + 1;
    ranks.push(rank);
  }
  return ranks;
}
