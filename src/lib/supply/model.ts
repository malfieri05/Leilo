/** Weeks of supply for KEHE stock: units on hand ÷ average weekly units shipped to stores. */

/** Weeks of store shipments the average uses, ending at the newest KEHE week loaded. */
export const SUPPLY_WEEKS = 8;
/** Under this many weeks is red. */
export const SUPPLY_RED_UNDER = 2;
/** Up to this many weeks (from the red line) is amber; above it is normal. */
export const SUPPLY_AMBER_UP_TO = 4;

export type SupplyLevel = "red" | "amber" | "normal" | "no-sales";

/** One KEHE SKU (UPC) across every KEHE warehouse in the latest stock report. */
export type SupplyInput = {
  upc: string;
  /** KEHE's item description from the stock report. */
  description: string;
  /** The crosswalk SKU the UPC's order lines map to, or null when no order line names this UPC. */
  masterSku: string | null;
  flavor: string | null;
  /** "can" or "powder" for flavored cans and drink-mix sticks, else null. */
  kind: "can" | "powder" | null;
  fourPack: boolean;
  /** Warehouses listing the UPC in the stock report, and how many hold any units. */
  warehouses: number;
  warehousesWithStock: number;
  onHand: number;
  /** Units shipped to stores in the SUPPLY_WEEKS weeks (4-packs counted as packs, like the stock report). */
  unitsShipped: number;
};

export type SupplyRow = SupplyInput & {
  avgWeekly: number;
  /** Null when nothing shipped in the window ("no recent sales"). */
  weeks: number | null;
  level: SupplyLevel;
};

export type SupplySnapshot = {
  /** Date of the KEHE stock report (from its file name), or the day it was read when the name has no date. */
  stockDate: string | null;
  stockFile: string | null;
  /** The shipment weeks used: report weeks after `salesFrom`, up to and including `salesThrough`. */
  salesFrom: string | null;
  salesThrough: string | null;
  rows: SupplyRow[];
  /** UPCs left out because their SKU is retired or not a product. */
  skipped: { upc: string; description: string; status: string }[];
};

export function weeksOfSupply(onHand: number, avgWeekly: number): number | null {
  if (!(avgWeekly > 0)) return null;
  return Math.max(onHand, 0) / avgWeekly;
}

export function supplyLevel(weeks: number | null): SupplyLevel {
  if (weeks == null) return "no-sales";
  if (weeks < SUPPLY_RED_UNDER) return "red";
  if (weeks <= SUPPLY_AMBER_UP_TO) return "amber";
  return "normal";
}

/** Rows lowest weeks of supply first; SKUs with no recent sales last, by name. */
export function supplyRows(inputs: SupplyInput[], weeks = SUPPLY_WEEKS): SupplyRow[] {
  return inputs
    .map((input) => {
      const avgWeekly = input.unitsShipped / weeks;
      const value = weeksOfSupply(input.onHand, avgWeekly);
      return { ...input, avgWeekly, weeks: value, level: supplyLevel(value) };
    })
    .sort((a, b) => {
      if (a.weeks == null || b.weeks == null) {
        if (a.weeks != null) return -1;
        if (b.weeks != null) return 1;
        return supplyName(a).localeCompare(supplyName(b));
      }
      return a.weeks - b.weeks || supplyName(a).localeCompare(supplyName(b));
    });
}

export function supplyCounts(rows: SupplyRow[]) {
  return {
    red: rows.filter((row) => row.level === "red").length,
    amber: rows.filter((row) => row.level === "amber").length,
    noSales: rows.filter((row) => row.level === "no-sales").length,
    total: rows.length,
  };
}

/** The crosswalk SKU name when known, else KEHE's description. */
export function supplyName(row: Pick<SupplyInput, "masterSku" | "description">) {
  return row.masterSku ?? row.description;
}

/** The date a KEHE stock file name starts with ("12-21-26 Inventory Stock Status.xlsx" → 2026-12-21). */
export function stockFileDate(fileName: string | null | undefined): string | null {
  const match = /^\s*(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})\b/.exec(fileName ?? "");
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Weeks of supply as shown: one decimal under 10, whole weeks above. */
export function formatWeeks(weeks: number | null) {
  if (weeks == null) return "No recent sales";
  if (weeks >= 10) return `${Math.round(weeks)} wk`;
  return `${(Math.round(weeks * 10) / 10).toFixed(1)} wk`;
}

/** KEHE SKUs for a flavor, for the flavor rows on the KEHE distributor page. */
export function supplyForFlavor(rows: SupplyRow[], flavor: string, kind: "can" | "powder") {
  return rows
    .filter((row) => row.flavor === flavor && row.kind === kind)
    .sort((a, b) => Number(a.fourPack) - Number(b.fourPack));
}
