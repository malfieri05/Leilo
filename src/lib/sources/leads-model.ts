import { productFamily, type ProductFamily } from "@/lib/sources/sales-overview-model";

export type SellableFamily = Extract<ProductFamily, "RTDs/Cans" | "Kava Powders">;
export type LeadChannel = "KEHE" | "Direct" | "DSD";

export type CatalogSlot = {
  family: SellableFamily;
  slotKey: string;
  label: string;
  sku: string;
};

export type FlavorDef = {
  key: string;
  label: string;
  patterns: RegExp[];
};

/** Current sparkling can lineup (6). */
export const CAN_FLAVOR_DEFS: FlavorDef[] = [
  { key: "raspberry-hibiscus", label: "Raspberry Hibiscus", patterns: [/raspberry\s*hibiscus/i] },
  {
    key: "tangerine-mango",
    label: "Tangerine Mango",
    patterns: [/tangerine\s*mango/i, /tango\s*berry/i],
  },
  { key: "blackberry-orange", label: "Blackberry Orange", patterns: [/blackberry\s*orange/i] },
  { key: "lime-margarita", label: "Lime Margarita", patterns: [/lime\s*margarita/i] },
  { key: "moscow-mule", label: "Moscow Mule", patterns: [/moscow\s*mule/i, /lemon\s*ginger/i] },
  {
    key: "pina-colada",
    label: "Piña Colada",
    patterns: [/pi[nñ]a\s*colada/i, /pineapple\s*mango/i],
  },
];

/** Drink-mix stick lineup (3). */
export const POWDER_FLAVOR_DEFS: FlavorDef[] = [
  { key: "lemon-lime", label: "Lemon Lime", patterns: [/lemon\s*lime/i] },
  { key: "berry", label: "Berry", patterns: [/(?<!black)berry/i] },
  { key: "orange", label: "Orange", patterns: [/(?<!blackberry\s)\borange\b/i] },
];

export type AssortmentCarried = {
  cans: Set<string>;
  powders: Set<string>;
  extract: boolean;
  flakes: boolean;
};

/** Cans and drink mixes. Flakes and extract stay off the generic upsell SKU list. */
export function isUpsellSku(sku: string | null, title: string | null) {
  const family = productFamily(sku, title);
  return family === "RTDs/Cans" || family === "Kava Powders";
}

export function isKavaBarIndustry(industry: string) {
  return /kava\s*bars?/i.test(industry.trim());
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
  const matched =
    family === "RTDs/Cans" ? matchFlavor(label, sku, CAN_FLAVOR_DEFS) : matchFlavor(label, sku, POWDER_FLAVOR_DEFS);
  const flavor = matched?.key ?? flavorToken(sku, label);
  return {
    family,
    slotKey: `${family}:${flavor}`,
    label: matched?.label ?? (label.trim() || sku),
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

/** Map purchased lines (past window) onto the fixed can/powder lineup plus extract/flakes. */
export function accumulateAssortment(
  lines: Iterable<{ sku: string; title: string }>,
  empty: AssortmentCarried = { cans: new Set(), powders: new Set(), extract: false, flakes: false },
): AssortmentCarried {
  for (const line of lines) {
    const family = productFamily(line.sku, line.title);
    const blob = `${line.sku} ${line.title}`;
    if (family === "Kava Extract") {
      empty.extract = true;
      continue;
    }
    if (family === "Kava Flakes") {
      empty.flakes = true;
      continue;
    }
    if (family === "RTDs/Cans") {
      const hit = matchFlavor(line.title, line.sku, CAN_FLAVOR_DEFS);
      if (hit) empty.cans.add(hit.key);
      continue;
    }
    if (family === "Kava Powders") {
      const hit = matchFlavor(line.title, line.sku, POWDER_FLAVOR_DEFS);
      if (hit) empty.powders.add(hit.key);
      continue;
    }
    // Unmapped extract/flake wording without family hit
    if (/\bextract\b/i.test(blob)) empty.extract = true;
    if (/\bflakes?\b/i.test(blob)) empty.flakes = true;
  }
  return empty;
}

export function assortmentCoverage(carried: AssortmentCarried) {
  const cans = `${carried.cans.size}/${CAN_FLAVOR_DEFS.length}`;
  const powders = `${carried.powders.size}/${POWDER_FLAVOR_DEFS.length}`;
  return `Cans ${cans} · Powders ${powders}`;
}

/** High-volume accounts that already carry cans or powders (any of the fixed lineup). */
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

/**
 * Channel-specific upsell rules against the fixed 6 cans / 3 powders (and Direct kava-bar extract/flakes).
 * Carried assortment should already be limited to the past-6-months purchase window.
 */
export function channelUpsellFit(channel: LeadChannel, industry: string, carried: AssortmentCarried) {
  const missingCans = CAN_FLAVOR_DEFS.filter((def) => !carried.cans.has(def.key)).map((def) => def.label);
  const missingPowders = POWDER_FLAVOR_DEFS.filter((def) => !carried.powders.has(def.key)).map((def) => def.label);
  const coverage = assortmentCoverage(carried);
  const hasCans = carried.cans.size > 0;
  const extractOrFlakes = carried.extract || carried.flakes;

  if (channel === "DSD") {
    return {
      qualify: missingCans.length > 0,
      coverage: `Cans ${carried.cans.size}/${CAN_FLAVOR_DEFS.length}`,
      missing: missingCans,
    };
  }

  if (channel === "Direct" && isKavaBarIndustry(industry)) {
    const missing: string[] = [];
    let qualify = false;
    if (extractOrFlakes && !hasCans) {
      qualify = true;
      missing.push(...CAN_FLAVOR_DEFS.map((def) => def.label));
    }
    if (hasCans && !extractOrFlakes) {
      qualify = true;
      missing.push("Extract or flakes");
    }
    if (missingCans.length > 0) {
      qualify = true;
      for (const label of missingCans) {
        if (!missing.includes(label)) missing.push(label);
      }
    }
    return { qualify, coverage, missing };
  }

  // KEHE, and Direct non–kava-bar
  const qualify = missingCans.length > 0 || missingPowders.length > 0;
  return { qualify, coverage, missing: [...missingCans, ...missingPowders] };
}

function matchFlavor(title: string, sku: string, defs: FlavorDef[]) {
  const text = `${title} ${sku}`.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return defs.find((def) => def.patterns.some((pattern) => pattern.test(text))) ?? null;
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
