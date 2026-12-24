import { FIT_ACTIVE_DAYS, FIT_ADOPTION_DAYS, FIT_RULES, PRODUCT_FIT_DEFAULTS, startingFitRule, type FitRule } from "@/config/product-fit";
import { POD_KINDS, type PodKind } from "@/lib/pods/events";
import { addDays } from "@/lib/sources/sales-overview-model";

/**
 * Product Fit decides which never-ordered product types POD Gaps flags as product opportunities, per Industry Type.
 * Rules (Always / Auto / Never) are set per Industry Type × product type on Admin > Product Fit; see
 * `src/config/product-fit.ts` for the starting rules.
 *
 * Peer adoption: the share of the Industry Type's active locations (a paid order in the last 90 days) that bought the
 * product type in the last 12 months. Auto is a fit when adoption is at least `minAdoption` and the Industry Type has
 * at least `minActive` active locations. Locations with no Industry Type are compared against all active locations.
 */

export type FitSettings = { minAdoption: number; minActive: number };
/** Rules an admin set, by Industry Type ("" for blank) and product type. A cell not set uses the starting rule. */
export type FitOverrides = Record<string, Partial<Record<PodKind, FitRule>>>;
export type FitConfig = { rules: FitOverrides; settings: FitSettings };

export const STARTING_FIT_CONFIG: FitConfig = { rules: {}, settings: { ...PRODUCT_FIT_DEFAULTS } };

/** The key for a location's Industry Type: the HubSpot value, trimmed; "" when blank. */
export function industryKey(industry: string | null | undefined) {
  return (industry ?? "").trim();
}

export function ruleFor(config: FitConfig, industry: string, kind: PodKind): FitRule {
  return config.rules[industry]?.[kind] ?? startingFitRule(industry, kind);
}

/**
 * Why a cell is or is not a fit. always / never: the rule. adopted: Auto, adoption at or above the threshold.
 * below: Auto, adoption under the threshold. few: Auto, fewer active locations than the minimum.
 */
export type FitReason = "always" | "never" | "adopted" | "below" | "few";

export type FitCell = {
  rule: FitRule;
  /** Active locations compared (the Industry Type's, or all for blank). */
  active: number;
  /** Of those, the ones that bought the product type in the last 12 months. */
  buyers: number;
  /** buyers ÷ active, or null with no active locations. */
  adoption: number | null;
  fit: boolean;
  reason: FitReason;
};

export type FitRow = { industry: string; cells: Record<PodKind, FitCell> };

export type FitTable = {
  asOf: string;
  settings: FitSettings;
  /** One row per Industry Type among the locations, most active first; blank ("") always, last. */
  rows: FitRow[];
};

type FitLocation = {
  industry: string | null;
  lastOrder: string | null;
  items: readonly { kind: PodKind; last: string }[];
};

type Tally = { active: number; buyers: Record<PodKind, number> };

const emptyTally = (): Tally => ({ active: 0, buyers: { can: 0, powder: 0, extract: 0, flakes: 0 } });

export function fitCell(rule: FitRule, tally: Tally, kind: PodKind, settings: FitSettings): FitCell {
  const { active } = tally;
  const buyers = tally.buyers[kind];
  const adoption = active ? buyers / active : null;
  if (rule === "always") return { rule, active, buyers, adoption, fit: true, reason: "always" };
  if (rule === "never") return { rule, active, buyers, adoption, fit: false, reason: "never" };
  if (active < settings.minActive) return { rule, active, buyers, adoption, fit: false, reason: "few" };
  // Compared as counts, so 3 of 20 is exactly 15%.
  const fit = buyers >= settings.minAdoption * active - 1e-9;
  return { rule, active, buyers, adoption, fit, reason: fit ? "adopted" : "below" };
}

/** Peer adoption and the fit of every Industry Type × product type, from the locations and their orders. */
export function fitTable(locations: readonly FitLocation[], asOf: string, config: FitConfig): FitTable {
  const activeFrom = addDays(asOf, -FIT_ACTIVE_DAYS);
  const adoptionFrom = addDays(asOf, -FIT_ADOPTION_DAYS);
  const all = emptyTally();
  const groups = new Map<string, Tally>([["", emptyTally()]]);
  for (const location of locations) {
    const key = industryKey(location.industry);
    const tally = groups.get(key) ?? emptyTally();
    groups.set(key, tally);
    if (!(location.lastOrder && location.lastOrder > activeFrom && location.lastOrder <= asOf)) continue;
    tally.active += 1;
    all.active += 1;
    for (const kind of POD_KINDS) {
      if (location.items.some((item) => item.kind === kind && item.last > adoptionFrom && item.last <= asOf)) {
        tally.buyers[kind] += 1;
        all.buyers[kind] += 1;
      }
    }
  }
  const rows = [...groups.entries()]
    .map(([industry, tally]): FitRow => {
      const base = industry ? tally : all;
      const cells = Object.fromEntries(
        POD_KINDS.map((kind) => [kind, fitCell(ruleFor(config, industry, kind), base, kind, config.settings)]),
      ) as Record<PodKind, FitCell>;
      return { industry, cells };
    })
    .sort((a, b) => {
      if (!a.industry !== !b.industry) return a.industry ? -1 : 1;
      const active = (row: FitRow) => (row.industry ? row.cells.can.active : 0);
      return active(b) - active(a) || a.industry.localeCompare(b.industry);
    });
  return { asOf, settings: { ...config.settings }, rows };
}

const indexes = new WeakMap<FitTable, Map<string, FitRow>>();

/** The fit row for an Industry Type, or null when the table has none (never for locations it was built from). */
export function fitRow(table: FitTable, industry: string | null | undefined): FitRow | null {
  let index = indexes.get(table);
  if (!index) {
    index = new Map(table.rows.map((row) => [row.industry, row]));
    indexes.set(table, index);
  }
  return index.get(industryKey(industry)) ?? null;
}

/** The never-ordered types that are a fit for this Industry Type: its product opportunities. */
export function fittingKinds(never: readonly PodKind[], industry: string | null | undefined, table: FitTable): PodKind[] {
  const row = fitRow(table, industry);
  return row ? never.filter((kind) => row.cells[kind].fit) : [];
}

export function formatShare(share: number | null) {
  if (share == null) return "—";
  if (share > 0 && share < 0.005) return "<1%";
  return `${Math.round(share * 100)}%`;
}

/** "Kava Bars", "Liquor Stores", "Smoke/Head Shops", "Independent Grocery stores", "all active stores" (blank). */
export function peerLabel(industry: string) {
  if (!industry) return "all active stores";
  if (/s$/i.test(industry)) return industry;
  if (/(store|shop)$/i.test(industry)) return `${industry}s`;
  return `${industry} stores`;
}

/** Why a never-ordered type is flagged: "marked as a fit", "38% of Kava Bars carry it". */
export function opportunityReason(cell: FitCell, industry: string) {
  if (cell.reason === "always") return "marked as a fit";
  return `${formatShare(cell.adoption)} of ${peerLabel(industry)} carry it`;
}

/** Why a never-ordered type is not flagged. */
export function notShownReason(cell: FitCell, industry: string, settings: FitSettings) {
  if (cell.reason === "never") return `not a fit for ${industry || "stores with no Industry Type"}`;
  if (cell.reason === "few") return `fewer than ${settings.minActive} active ${industry ? peerLabel(industry) : "stores"}`;
  if (!cell.buyers) return `no ${industry ? peerLabel(industry) : "active stores"} carry it`;
  return `only ${formatShare(cell.adoption)} of ${peerLabel(industry)} carry it, under ${formatShare(settings.minAdoption)}`;
}

/**
 * The same rules always in the same order (industries sorted, product types in POD order), so a config used as a
 * cache key finds the entry whichever way it was read or built.
 */
export function canonicalFitConfig(config: FitConfig): FitConfig {
  const rules: FitOverrides = {};
  for (const industry of Object.keys(config.rules).sort()) {
    const cells = config.rules[industry];
    for (const kind of POD_KINDS) if (cells?.[kind]) (rules[industry] ??= {})[kind] = cells[kind];
  }
  return { rules, settings: { minAdoption: config.settings.minAdoption, minActive: config.settings.minActive } };
}

/** A stored config, checked: unknown rules and product types are dropped, settings kept in range. */
export function cleanFitConfig(value: unknown): FitConfig {
  const input = (value && typeof value === "object" ? value : {}) as { rules?: unknown; settings?: unknown };
  const rules: FitOverrides = {};
  if (input.rules && typeof input.rules === "object") {
    for (const [industry, cells] of Object.entries(input.rules as Record<string, unknown>)) {
      if (!cells || typeof cells !== "object") continue;
      for (const kind of POD_KINDS) {
        const rule = (cells as Record<string, unknown>)[kind];
        if (FIT_RULES.includes(rule as FitRule)) (rules[industry.trim()] ??= {})[kind] = rule as FitRule;
      }
    }
  }
  const settings = (input.settings && typeof input.settings === "object" ? input.settings : {}) as Record<string, unknown>;
  return { rules, settings: cleanSettings(settings.minAdoption, settings.minActive) };
}

export function cleanSettings(minAdoption: unknown, minActive: unknown): FitSettings {
  const share = Number(minAdoption);
  const count = Number(minActive);
  return {
    minAdoption: Number.isFinite(share) && share >= 0 && share <= 1 ? share : PRODUCT_FIT_DEFAULTS.minAdoption,
    minActive: Number.isInteger(count) && count >= 1 && count <= 100_000 ? count : PRODUCT_FIT_DEFAULTS.minActive,
  };
}
