import { pageMetaFor } from "@/lib/page-meta";
import { parseSalesQuery } from "@/lib/sources/sales-overview-model";
import { localDateStamp } from "@/lib/export/format";
import type { ExportSheet } from "@/lib/export/types";
import { searchRecord, slugPart, viewExportParts, viewFilterSummary } from "@/lib/export/view-context";

/** One cell read off the page, before spans are filled in. */
export type RawCell = { text: string; colSpan: number; rowSpan: number };

/** Lines cells up in columns. A cell that spans columns is written once. One that spans rows is repeated on each. */
export function alignCells(rows: RawCell[][]): string[][] {
  const grid: string[][] = [];
  rows.forEach((row, y) => {
    grid[y] ??= [];
    let x = 0;
    for (const cell of row) {
      while (grid[y][x] !== undefined) x += 1;
      for (let down = 0; down < cell.rowSpan && y + down < rows.length; down += 1) {
        const line = (grid[y + down] ??= []);
        for (let across = 0; across < cell.colSpan; across += 1) line[x + across] = across === 0 ? cell.text : "";
      }
      x += cell.colSpan;
    }
  });
  const width = Math.max(0, ...grid.map((row) => row.length));
  return grid.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? ""));
}

/** Screen text to CSV text: plain minus signs, single spaces, and nothing a spreadsheet would run as a formula. */
export function csvCell(value: string): string {
  const text = value.replace(/\u2212/g, "-").replace(/\s+/g, " ").trim();
  const risky = /^([=@]|[+-]+\s*[a-z(=@])/i.test(text);
  const safe = risky ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function matrixCsv(tables: string[][][]): string {
  return `${tables.map((rows) => rows.map((row) => row.map(csvCell).join(",")).join("\n")).join("\n\n")}\n`;
}

/** The same rows with only these columns, in this order. */
export function pickColumns(sheet: ExportSheet, keys: string[]): ExportSheet {
  return { ...sheet, columns: keys.flatMap((key) => sheet.columns.filter((column) => column.key === key)) };
}

/** page_table_region_period_filters_date.csv, leaving out whatever is not set. */
export function csvFileName(pathname: string, search: string, table?: string, record?: string | null, now = new Date()): string {
  const input = searchRecord(search);
  const parts = viewExportParts(pathname, search);
  let page = parts.page;
  let scope = [parts.region, parts.period];
  let extra: string[] = [];
  if (/^\/(accounts|locations|distributors)\/[^/]+$/.test(pathname) && pathname !== "/accounts/enrichment") {
    page = record?.trim() || pageMetaFor(pathname).title;
    const { query } = parseSalesQuery({ ...input, channel: "all" });
    scope = [query.region, query.range === "custom" && query.from && query.to ? `${query.from}-to-${query.to}` : query.range];
  } else {
    const named = ["Nationwide", "California", "Southeast", "Accounts", "Locations", "As of today", parts.periodLabel ?? ""];
    extra = viewFilterSummary(pathname, search)
      .split(" · ")
      .filter((bit) => parts.periodLabel || pathname === "/reorder-radar" || pathname === "/new-customers" ? !named.includes(bit) && !/^Last \d+ days$/.test(bit) : false);
  }
  const words = [page, table && slugPart(table) !== slugPart(page) ? table : null, ...scope.filter((bit) => bit !== "all" || bit === scope[1]), ...extra];
  const name = words
    .filter((word): word is string => Boolean(word))
    .map(slugPart)
    .join("_")
    .slice(0, 140);
  return `${name}_${localDateStamp(now)}.csv`;
}
