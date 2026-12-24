import type { SkuRow } from "@/lib/sources/sku-overview";

/** The SKU Info table: its columns, sorting and search. The page and the export both read this list. */

export type SkuCell = string | number | null;

export type SkuColumn = {
  key: string;
  label: string;
  kind: "text" | "number" | "money";
  /** How the column is read, when the label is not enough. */
  tip?: string;
  value: (row: SkuRow) => SkuCell;
};

export const FORMAT_LABELS: Record<SkuRow["format"], string> = { single: "Single can", "four-pack": "4-pack", stick: "Sticks" };

/** "Raspberry Hibiscus" from "Leilo Kava Tonic, Raspberry Hibiscus (4-Pack)". Null when the name has no flavor part. */
export function skuFlavor(description: string): string | null {
  const comma = description.lastIndexOf(",");
  if (comma < 0) return null;
  return (
    description
      .slice(comma + 1)
      .replace(/\([^)]*\)\s*$/, "")
      .replace(/\s+sticks?\s*$/i, "")
      .trim() || null
  );
}

const logistic = (key: string) => (row: SkuRow) => row.logistics[key]?.trim() || null;
const logisticNumber = (key: string) => (row: SkuRow) => {
  const raw = row.logistics[key]?.trim();
  if (!raw) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) ? Math.round(amount * 1000) / 1000 : raw;
};

const UNIT_TIP = "One unit is one can, one 4-pack or one stick.";

export const SKU_COLUMNS: SkuColumn[] = [
  { key: "sku", label: "SKU", kind: "text", value: (row) => row.description },
  { key: "type", label: "Type", kind: "text", value: (row) => row.category || null },
  { key: "flavor", label: "Flavor", kind: "text", tip: "Read from the SKU name.", value: (row) => skuFlavor(row.description) },
  { key: "pack", label: "Pack", kind: "text", value: (row) => FORMAT_LABELS[row.format] },
  { key: "size", label: "Size", kind: "text", value: (row) => row.unitSize },
  { key: "inner", label: "Inner pack", kind: "number", tip: "Units in each inner box. Blank when the case has none.", value: (row) => numberOrText(row.innerPack) },
  { key: "case", label: "Case pack", kind: "number", tip: "Cans or 4-packs per case. For sticks, inner boxes per case.", value: (row) => row.masterPack },
  { key: "item", label: "Item #", kind: "text", value: (row) => row.itemNumber },
  { key: "kehe", label: "KEHE #", kind: "text", value: (row) => row.keheEsn },
  { key: "unitUpc", label: "Unit UPC", kind: "text", value: (row) => row.unitUpc },
  { key: "caseUpc", label: "Case UPC", kind: "text", value: (row) => row.caseUpc },
  { key: "gtin", label: "GTIN", kind: "text", value: (row) => row.gtin },
  { key: "fobUnit", label: "FOB unit", kind: "money", tip: UNIT_TIP, value: (row) => row.fobUnit },
  { key: "fobCase", label: "FOB case", kind: "money", value: (row) => row.fobCase },
  { key: "deliveredUnit", label: "Delivered unit", kind: "money", tip: UNIT_TIP, value: (row) => row.deliveredUnit },
  { key: "deliveredCase", label: "Delivered case", kind: "money", value: (row) => row.deliveredCase },
  { key: "dsdUnit", label: "DSD unit", kind: "money", tip: UNIT_TIP, value: (row) => row.dsdUnit },
  { key: "dsdCase", label: "DSD case", kind: "money", value: (row) => row.dsdCase },
  { key: "msrp", label: "MSRP", kind: "money", value: (row) => row.msrp },
  { key: "pallet", label: "Pallet", kind: "text", value: logistic("pallet") },
  { key: "caseWeight", label: "Case weight", kind: "number", value: logisticNumber("caseWeight") },
  { key: "caseCube", label: "Case cube", kind: "number", value: logisticNumber("caseCube") },
  { key: "shelfLife", label: "Shelf life", kind: "number", value: logisticNumber("shelfLife") },
  { key: "dateCoding", label: "Date coding", kind: "text", value: logistic("dateCoding") },
];

function numberOrText(raw: string | null): SkuCell {
  if (!raw?.trim()) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) ? amount : raw;
}

/** Columns the price list fills for at least one SKU. An empty column would only take up space. */
export function filledColumns(rows: SkuRow[]): SkuColumn[] {
  return SKU_COLUMNS.filter((column) => rows.some((row) => column.value(row) != null));
}

export type SkuSort = { key: string; dir: "asc" | "desc" };

/** Rows by one column, blanks last either way. No sort keeps the price list's own order. */
export function sortSkus(rows: SkuRow[], sort: SkuSort | null): SkuRow[] {
  const column = sort && SKU_COLUMNS.find((item) => item.key === sort.key);
  if (!sort || !column) return rows;
  const way = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = column.value(a);
    const right = column.value(b);
    if (left == null || right == null) return left == null ? (right == null ? 0 : 1) : -1;
    if (typeof left === "number" && typeof right === "number") return way * (left - right);
    return way * String(left).localeCompare(String(right), "en", { numeric: true });
  });
}

/** Matches the name, flavor and every product number. UPCs match with or without their dashes. */
export function matchesSku(row: SkuRow, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  const codes = [row.unitUpc, row.caseUpc, row.gtin, row.keheEsn, row.itemNumber].filter(Boolean).join(" ").toLowerCase();
  if (`${row.description} ${row.category} ${FORMAT_LABELS[row.format]} ${codes}`.toLowerCase().includes(query)) return true;
  const digits = query.replace(/[-\s]/g, "");
  return /^\d{4,}$/.test(digits) && codes.replaceAll("-", "").includes(digits);
}
