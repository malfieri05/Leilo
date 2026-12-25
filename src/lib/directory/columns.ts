import { ACCOUNT_SORTS, DISTRIBUTOR_SORTS, LOCATION_SORTS, PAGE_SIZES, one, type SearchInput } from "@/lib/directory/params";
import type { DirectoryLevel, DirectoryScope } from "@/lib/directory/types";
import { isQuarterKey } from "@/lib/sources/sales-overview-model";

export const NO_INDUSTRY = "Needs a type";

/** Header for the revenue column, so it names the period the global filter is on. */
export function revenueLabel(scope: Pick<DirectoryScope, "range"> & { periodLabel?: string }) {
  if (scope.range === "ytd") return "YTD revenue";
  if (scope.range === "mtd") return "MTD revenue";
  if (scope.range === "qtd") return "QTD revenue";
  if (isQuarterKey(scope.range) && scope.periodLabel) return `${scope.periodLabel} revenue`;
  if (scope.range === "all") return "Revenue (all time)";
  return "Revenue (period)";
}

/** Header for an order count, named for the same period. */
export function ordersLabel(scope: Pick<DirectoryScope, "range"> & { periodLabel?: string }) {
  if (scope.range === "ytd") return "Orders YTD";
  if (scope.range === "mtd") return "Orders MTD";
  if (scope.range === "qtd") return "Orders QTD";
  if (isQuarterKey(scope.range) && scope.periodLabel) return `Orders ${scope.periodLabel}`;
  if (scope.range === "all") return "Orders (all time)";
  return "Orders (period)";
}

export type DirectoryColumn = {
  id: string;
  label: string;
  /** Sort key sent to the data layer. Columns without one cannot be sorted. */
  sort?: string;
  /** The name column cannot be hidden. */
  locked?: boolean;
  right?: boolean;
  /** Off until the user turns it on in the Columns menu. */
  optional?: boolean;
  /** COLUMNS_VERSION that added this column. Lists saved before it get the column once. */
  since?: number;
};

/** A directory table with its own columns and remembered choices. */
export type DirectoryTable = DirectoryLevel | "distributors";

export const ACCOUNT_COLUMNS: readonly DirectoryColumn[] = [
  { id: "name", label: "Account", sort: "name", locked: true },
  { id: "industry", label: "Industry type", sort: "industry" },
  { id: "status", label: "Status", sort: "status" },
  { id: "through", label: "Buys through" },
  { id: "locations", label: "Locations (ordering / total)", sort: "locations", right: true },
  { id: "penetration", label: "Penetration %", sort: "penetration", right: true },
  { id: "lastOrder", label: "Last order", sort: "lastOrder" },
  { id: "revenue", label: "Revenue", sort: "revenue", right: true },
  { id: "runRate", label: "Avg monthly revenue", sort: "runRate", right: true, since: 3 },
  { id: "change", label: "vs last year", sort: "change", right: true },
  { id: "skus", label: "Can PODs", sort: "skus", right: true },
  { id: "mixPods", label: "Kava powder PODs", sort: "mixPods", right: true },
  { id: "extractPods", label: "Kava extract PODs", sort: "extractPods", right: true },
  { id: "flakesPods", label: "Kava flakes PODs", sort: "flakesPods", right: true },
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
  { id: "runRate", label: "Avg monthly revenue", sort: "runRate", right: true, since: 3 },
  { id: "change", label: "vs last year", sort: "change", right: true },
  { id: "skus", label: "Can PODs", sort: "skus", right: true },
  { id: "mixPods", label: "Kava powder PODs", sort: "mixPods", right: true },
  { id: "extractPods", label: "Kava extract PODs", sort: "extractPods", right: true },
  { id: "flakesPods", label: "Kava flakes PODs", sort: "flakesPods", right: true },
  { id: "hubspot", label: "Open in HubSpot" },
];

export const DISTRIBUTOR_COLUMNS: readonly DirectoryColumn[] = [
  { id: "name", label: "Distributor", sort: "name", locked: true },
  { id: "kind", label: "Type", sort: "kind" },
  { id: "territory", label: "Territory", sort: "territory" },
  { id: "status", label: "Status", sort: "status" },
  { id: "accounts", label: "Accounts served", sort: "accounts", right: true },
  { id: "locations", label: "Locations served", sort: "locations", right: true },
  { id: "salesTo", label: "Sales to", sort: "salesTo", right: true },
  { id: "salesThrough", label: "Sales through", sort: "salesThrough", right: true },
  { id: "change", label: "Sales through vs last year", sort: "change", right: true, optional: true },
  { id: "skus", label: "Can PODs", sort: "skus", right: true },
  { id: "mixPods", label: "Kava powder PODs", sort: "mixPods", right: true },
  { id: "extractPods", label: "Kava extract PODs", sort: "extractPods", right: true },
  { id: "flakesPods", label: "Kava flakes PODs", sort: "flakesPods", right: true },
  { id: "canVelocity", label: "Can velocity", sort: "canVelocity", right: true, since: 2 },
  { id: "powderVelocity", label: "Kava powder velocity", sort: "powderVelocity", right: true, optional: true },
  { id: "fillRate", label: "Fill rate", sort: "fillRate", right: true, optional: true },
  { id: "firstOrder", label: "First order date", sort: "firstOrder", optional: true },
  { id: "lastOrder", label: "Last order", sort: "lastOrder" },
  { id: "hubspot", label: "Open in HubSpot" },
];

const COLUMNS: Record<DirectoryTable, readonly DirectoryColumn[]> = {
  accounts: ACCOUNT_COLUMNS,
  locations: LOCATION_COLUMNS,
  distributors: DISTRIBUTOR_COLUMNS,
};

const SORTS: Record<DirectoryTable, readonly string[]> = {
  accounts: ACCOUNT_SORTS,
  locations: LOCATION_SORTS,
  distributors: DISTRIBUTOR_SORTS,
};

export function columnLabel(column: DirectoryColumn, scope: Pick<DirectoryScope, "range"> & { periodLabel?: string }) {
  return column.id === "revenue" ? revenueLabel(scope) : column.label;
}

export function columnsFor(table: DirectoryTable) {
  return COLUMNS[table];
}

/** Columns showing before the user changes anything. */
export function defaultColumns(table: DirectoryTable) {
  return columnsFor(table)
    .filter((column) => !column.optional)
    .map((column) => column.id);
}

/** Cookie that remembers sort, columns, and page size per table, so the server can render them. */
export function prefsCookieName(table: DirectoryTable) {
  return `leilo-dir-${table}`;
}

/** Raise this and set `since` on a new default column, so people with a saved column list still see it once. */
export const COLUMNS_VERSION = 3;

export type DirectoryPrefs = {
  /** COLUMNS_VERSION when `cols` was saved. */
  v?: number;
  sort?: string;
  dir?: "asc" | "desc";
  size?: number;
  /** Visible column ids. Missing means the default columns. */
  cols?: string[];
};

export function parsePrefsCookie(raw: string | null | undefined, table: DirectoryTable): DirectoryPrefs {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(decodeURIComponent(raw));
  } catch {
    return {};
  }
  if (!value || typeof value !== "object") return {};
  const record = value as Record<string, unknown>;
  const sorts = SORTS[table];
  const prefs: DirectoryPrefs = {};
  if (typeof record.sort === "string" && sorts.includes(record.sort)) prefs.sort = record.sort;
  if (record.dir === "asc" || record.dir === "desc") prefs.dir = record.dir;
  if (typeof record.size === "number" && (PAGE_SIZES as readonly number[]).includes(record.size)) {
    prefs.size = record.size;
  }
  if (Array.isArray(record.cols)) {
    const saved = typeof record.v === "number" ? record.v : 1;
    const added = columnsFor(table).filter((column) => !column.optional && (column.since ?? 1) > saved);
    prefs.v = saved;
    prefs.cols = sanitizeColumns([...record.cols.map(String), ...added.map((column) => column.id)], table);
  }
  return prefs;
}

/** Keeps known ids in table order and always keeps the name column. */
export function sanitizeColumns(ids: string[], table: DirectoryTable) {
  const known = columnsFor(table);
  return known.filter((column) => column.locked || ids.includes(column.id)).map((column) => column.id);
}

/**
 * URL params win. Anything the URL leaves out falls back to the remembered cookie choice.
 * Returns an input the normal parsers can read, plus the visible columns.
 */
export function applyDirectoryPrefs(
  input: SearchInput,
  table: DirectoryTable,
  cookieValue: string | null | undefined,
): { input: SearchInput; columns: string[]; remembered: boolean } {
  const prefs = parsePrefsCookie(cookieValue, table);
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
  const cols = urlCols
    ? urlCols === "all"
      ? columnsFor(table).map((column) => column.id)
      : sanitizeColumns(urlCols.split(","), table)
    : prefs.cols
      ? prefs.cols
      : defaultColumns(table);
  if (!urlCols && prefs.cols) remembered = true;
  return { input: merged, columns: cols, remembered };
}
