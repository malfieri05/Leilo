import { ACCOUNT_SORTS, LOCATION_SORTS, PAGE_SIZES, one, type SearchInput } from "@/lib/directory/params";
import type { DirectoryLevel, DirectoryScope } from "@/lib/directory/types";

export const NO_INDUSTRY = "Needs a type";

/** Header for the revenue column, so it names the period the global filter is on. */
export function revenueLabel(scope: Pick<DirectoryScope, "range">) {
  if (scope.range === "ytd") return "YTD revenue";
  if (scope.range === "mtd") return "MTD revenue";
  if (scope.range === "all") return "Revenue (all time)";
  return "Revenue (period)";
}

export type DirectoryColumn = {
  id: string;
  label: string;
  /** Sort key sent to the data layer. Columns without one cannot be sorted. */
  sort?: string;
  /** The name column cannot be hidden. */
  locked?: boolean;
  right?: boolean;
};

export const ACCOUNT_COLUMNS: readonly DirectoryColumn[] = [
  { id: "name", label: "Account", sort: "name", locked: true },
  { id: "industry", label: "Industry type", sort: "industry" },
  { id: "status", label: "Status", sort: "status" },
  { id: "through", label: "Buys through" },
  { id: "locations", label: "Locations (ordering / total)", sort: "locations", right: true },
  { id: "penetration", label: "Penetration %", sort: "penetration", right: true },
  { id: "lastOrder", label: "Last order", sort: "lastOrder" },
  { id: "revenue", label: "Revenue", sort: "revenue", right: true },
  { id: "change", label: "vs last year", sort: "change", right: true },
  { id: "skus", label: "SKUs carried", sort: "skus", right: true },
  { id: "hubspot", label: "Open in HubSpot" },
];

export const LOCATION_COLUMNS: readonly DirectoryColumn[] = [
  { id: "name", label: "Location", sort: "name", locked: true },
  { id: "account", label: "Parent account", sort: "account" },
  { id: "industry", label: "Industry type", sort: "industry" },
  { id: "status", label: "Status", sort: "status" },
  { id: "through", label: "Buys through" },
  { id: "state", label: "State", sort: "state" },
  { id: "lastOrder", label: "Last order", sort: "lastOrder" },
  { id: "revenue", label: "Revenue", sort: "revenue", right: true },
  { id: "change", label: "vs last year", sort: "change", right: true },
  { id: "skus", label: "SKUs carried", sort: "skus", right: true },
  { id: "hubspot", label: "Open in HubSpot" },
];

export function columnLabel(column: DirectoryColumn, scope: Pick<DirectoryScope, "range">) {
  return column.id === "revenue" ? revenueLabel(scope) : column.label;
}

export function columnsFor(level: DirectoryLevel) {
  return level === "accounts" ? ACCOUNT_COLUMNS : LOCATION_COLUMNS;
}

/** Cookie that remembers sort, columns, and page size per level, so the server can render them. */
export function prefsCookieName(level: DirectoryLevel) {
  return `leilo-dir-${level}`;
}

export type DirectoryPrefs = {
  sort?: string;
  dir?: "asc" | "desc";
  size?: number;
  /** Visible column ids. Missing means every column. */
  cols?: string[];
};

export function parsePrefsCookie(raw: string | null | undefined, level: DirectoryLevel): DirectoryPrefs {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(decodeURIComponent(raw));
  } catch {
    return {};
  }
  if (!value || typeof value !== "object") return {};
  const record = value as Record<string, unknown>;
  const sorts: readonly string[] = level === "accounts" ? ACCOUNT_SORTS : LOCATION_SORTS;
  const prefs: DirectoryPrefs = {};
  if (typeof record.sort === "string" && sorts.includes(record.sort)) prefs.sort = record.sort;
  if (record.dir === "asc" || record.dir === "desc") prefs.dir = record.dir;
  if (typeof record.size === "number" && (PAGE_SIZES as readonly number[]).includes(record.size)) {
    prefs.size = record.size;
  }
  if (Array.isArray(record.cols)) {
    prefs.cols = sanitizeColumns(record.cols.map(String), level);
  }
  return prefs;
}

/** Keeps known ids in table order and always keeps the name column. */
export function sanitizeColumns(ids: string[], level: DirectoryLevel) {
  const known = columnsFor(level);
  return known.filter((column) => column.locked || ids.includes(column.id)).map((column) => column.id);
}

/**
 * URL params win. Anything the URL leaves out falls back to the remembered cookie choice.
 * Returns an input the normal parsers can read, plus the visible columns.
 */
export function applyDirectoryPrefs(
  input: SearchInput,
  level: DirectoryLevel,
  cookieValue: string | null | undefined,
): { input: SearchInput; columns: string[]; remembered: boolean } {
  const prefs = parsePrefsCookie(cookieValue, level);
  const merged: SearchInput = { ...input };
  let remembered = false;
  if (!one(input.sort) && prefs.sort) {
    merged.sort = prefs.sort;
    remembered = true;
    if (!one(input.dir) && prefs.dir) merged.dir = prefs.dir;
  }
  if (!one(input.size) && prefs.size) {
    merged.size = String(prefs.size);
    remembered = true;
  }
  const urlCols = one(input.cols);
  const everyColumn = columnsFor(level).map((column) => column.id);
  const cols = urlCols
    ? urlCols === "all"
      ? everyColumn
      : sanitizeColumns(urlCols.split(","), level)
    : prefs.cols
      ? prefs.cols
      : everyColumn;
  if (!urlCols && prefs.cols) remembered = true;
  return { input: merged, columns: cols, remembered };
}
