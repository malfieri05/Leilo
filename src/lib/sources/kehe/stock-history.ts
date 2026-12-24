import { valuesToCsv } from "@/lib/sources/google-sheets/sheet-values";
import { parseKeheStockStatus } from "@/lib/sources/kehe/parse-stock-status";

/**
 * Dated KEHE Stock Status history. Each report is the raw KeHE "Inventory Stock Status (RN0223_1)" table, never the
 * flag summary. A report is identified by the timestamp KeHE prints above the table, so the same report saved under two
 * file names is kept once.
 */

/** The first day a stock report is expected every day. Before it, reports came every other day. */
export const KEHE_STOCK_DAILY_FROM = "2026-12-24";

export type StockHistoryRow = {
  dcCode: string;
  dcName: string;
  rowKind: "sku" | "subtotal";
  /** '' on a DC subtotal row. */
  upc: string;
  description: string | null;
  vendorCasePack: number | null;
  qtyOnHand: number | null;
  qtyOnPo: number | null;
  weeksOnHand: number | null;
  weeksOnPo: number | null;
  qtyOnSalesOrder: number | null;
};

export type StockHistoryReport = {
  /** KeHE's own timestamp as local wall time, "2026-12-23T10:42:17". */
  keheTimestamp: string;
  /** The date part of keheTimestamp. */
  reportDate: string;
  rows: StockHistoryRow[];
};

const STAMP = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?/i;

/** The KeHE timestamp printed above the table ("12/23/2026 10:42:17 AM"), or null when the header has none. */
export function keheReportTimestamp(values: string[][]): string | null {
  for (const row of values.slice(0, 8)) {
    for (const cell of row) {
      const match = STAMP.exec(String(cell ?? ""));
      if (!match) continue;
      const [, month, day, year, hourText, minute, second, meridiem] = match;
      let hour = Number(hourText);
      if (meridiem) {
        const pm = meridiem.toUpperCase() === "PM";
        if (hour === 12) hour = pm ? 12 : 0;
        else if (pm) hour += 12;
      }
      const pad = (value: string | number) => String(value).padStart(2, "0");
      return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${minute}:${pad(second ?? "00")}`;
    }
  }
  return null;
}

/** The SKU and DC subtotal rows of one report. Throws when KeHE's timestamp is missing. */
export function parseStockHistoryReport(values: string[][]): StockHistoryReport {
  const keheTimestamp = keheReportTimestamp(values);
  if (!keheTimestamp) throw new Error("The report has no KeHE timestamp above the table.");
  const parsed = parseKeheStockStatus(valuesToCsv(values));
  const seen = new Set<string>();
  const rows: StockHistoryRow[] = [];
  for (const row of parsed.inventory ?? []) {
    // Blank lines after the last DC inherit its name; they carry no numbers.
    if (row.rowKind === "subtotal" && row.qtyOnHand == null) continue;
    const upc = row.rowKind === "sku" ? row.upc : "";
    const key = `${row.dcCode}|${upc}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      dcCode: row.dcCode,
      dcName: row.dcName,
      rowKind: row.rowKind,
      upc,
      description: row.description,
      vendorCasePack: row.vendorCasePack,
      qtyOnHand: row.qtyOnHand,
      qtyOnPo: row.qtyOnPo,
      weeksOnHand: row.weeksOnHand,
      weeksOnPo: row.weeksOnPo,
      qtyOnSalesOrder: row.qtyOnSalesOrder,
    });
  }
  if (!rows.some((row) => row.rowKind === "sku")) throw new Error("The report has no SKU rows.");
  return { keheTimestamp, reportDate: keheTimestamp.slice(0, 10), rows };
}

/** Days with no report are listed for the last 28 days only (the movement window). */
export const MISSING_DAYS_WINDOW = 28;

/**
 * Days from `dailyFrom` through `through` (both YYYY-MM-DD) with no report, within the last `windowDays`. Days before
 * `dailyFrom` are not checked: reports came every other day then.
 */
export function missingReportDays(
  reportDates: string[],
  through: string,
  dailyFrom = KEHE_STOCK_DAILY_FROM,
  windowDays = MISSING_DAYS_WINDOW,
): string[] {
  const have = new Set(reportDates);
  const missing: string[] = [];
  // Only the recent days, so the list in each run message and on the page stays short.
  const windowStart = new Date(`${through}T00:00:00Z`);
  windowStart.setUTCDate(windowStart.getUTCDate() - (windowDays - 1));
  const start = windowStart.toISOString().slice(0, 10);
  for (let day = start > dailyFrom ? start : dailyFrom; day <= through; day = nextDay(day)) {
    if (!have.has(day)) missing.push(day);
  }
  return missing;
}

/**
 * The files the daily job still has to read: not saved yet, and not already found to be a duplicate or unreadable in
 * the same Drive version ("fileId|modifiedTime" in `skipped`).
 */
export function stockFilesToRead<T extends { id: string; modifiedTime: string }>(
  files: T[],
  saved: Set<string>,
  skipped: Set<string>,
): T[] {
  return files.filter((file) => !saved.has(file.id) && !skipped.has(`${file.id}|${file.modifiedTime}`));
}

/** The newest day whose report should exist by `now`: today in Central time from 11:30 AM, else yesterday. */
export function expectedReportThrough(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return minutes >= 11 * 60 + 30 ? today : previousDay(today);
}

function nextDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function previousDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
