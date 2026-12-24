import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  expectedReportThrough,
  keheReportTimestamp,
  missingReportDays,
  parseStockHistoryReport,
  stockFilesToRead,
} from "@/lib/sources/kehe/stock-history";
import { recordSkippedStockFile, saveStockReport } from "@/lib/sources/kehe/stock-history-store";
import type { Sql } from "@/lib/db";

const HEADER = [
  "Enterprise\nSupplier",
  "Brand",
  "",
  "DC",
  "UPC",
  "Product Description",
  "Vendor\nCase Pack",
  "Quantity On Hand",
  "Quantity\nOn\nPurchase Order",
  "Weeks\non\nHand",
  "Weeks\non\nPO",
  "Quantity\non\nSales Order",
  "Notes",
];

function report(stamp: string): string[][] {
  return [
    ["", "", "Inventory Stock Status"],
    ["", "", "KeHE RN0223_1"],
    ["", "", stamp],
    [],
    HEADER,
    ["LEILO INC (02240825)", "", "", "", "", "", "", "53,349", "49,536", "6", "5", "3,795", ""],
    ["", "LEILO", "", "", "", "", "", "53,349", "49,536", "6", "5", "3,795", ""],
    ["", "", "", "Dallas/Fort Worth, TX", "", "", "", "3,454", "11,124", "4", "13", "372", ""],
    ["   ", "", "", "", "850031385009", "KAVA PINA COLADA RTD 12.00 FO", "12", "0", "4,356", "0", "23", "84", ""],
    ["   ", "", "", "", "850031385689", "KAVA RELAX BERRY PKT 0.15 OZ", "120", "250", "0", "250", "0", "0", ""],
    ["", "", "", "Romeoville, IL", "", "", "", "1,284", "0", "214", "0", "12", ""],
    ["   ", "", "", "", "850031385009", "KAVA PINA COLADA RTD 12.00 FO", "12", "288", "0", "0", "0", "0", ""],
    ["", "", "", "", "", "", "", "", "", "", "", "", ""],
    ["", "", "", "", "", "", "", "", "", "", "", "", ""],
  ];
}

describe("KEHE stock history reports", () => {
  it("reads KeHE's timestamp as local wall time", () => {
    assert.equal(keheReportTimestamp(report("12/23/2026 10:42:17 AM")), "2026-12-23T10:42:17");
    assert.equal(keheReportTimestamp(report("12/3/2026 12:05:00 PM")), "2026-12-03T12:05:00");
    assert.equal(keheReportTimestamp(report("12/3/2026 12:05:00 AM")), "2026-12-03T00:05:00");
    assert.equal(keheReportTimestamp(report("1/9/2027 3:07 PM")), "2027-01-09T15:07:00");
    assert.equal(keheReportTimestamp([["no date here"]]), null);
  });

  it("keeps each DC's SKU rows and subtotal once, and skips the supplier, brand and blank rows", () => {
    const parsed = parseStockHistoryReport(report("12/23/2026 10:42:17 AM"));
    assert.equal(parsed.reportDate, "2026-12-23");
    assert.deepEqual(
      parsed.rows.map((row) => `${row.dcCode}|${row.rowKind}|${row.upc}|${row.qtyOnHand}|${row.weeksOnHand}`),
      ["19|subtotal||3454|4", "19|sku|850031385009|0|0", "19|sku|850031385689|250|250", "18|subtotal||1284|214", "18|sku|850031385009|288|0"],
    );
    const pina = parsed.rows[1]!;
    assert.equal(pina.qtyOnPo, 4356);
    assert.equal(pina.weeksOnPo, 23);
    assert.equal(pina.qtyOnSalesOrder, 84);
    assert.equal(pina.vendorCasePack, 12);
  });

  it("refuses a report with no KeHE timestamp", () => {
    assert.throws(() => parseStockHistoryReport(report("pulled today")), /timestamp/);
  });

  it("lists the days with no report from the daily start", () => {
    assert.deepEqual(missingReportDays(["2026-12-21", "2026-12-23", "2026-12-25"], "2026-12-27", "2026-12-24"), [
      "2026-12-24",
      "2026-12-26",
      "2026-12-27",
    ]);
    assert.deepEqual(missingReportDays(["2026-12-23"], "2026-12-23", "2026-12-24"), []);
    // Only the last 28 days are listed, however long ago the daily reports started.
    const lastMonth = missingReportDays([], "2027-03-01", "2026-12-24");
    assert.equal(lastMonth.length, 28);
    assert.equal(lastMonth[0], "2027-02-02");
  });

  it("expects today's report from 11:30 AM Central", () => {
    assert.equal(expectedReportThrough(new Date("2026-12-24T17:29:00Z")), "2026-12-23");
    assert.equal(expectedReportThrough(new Date("2026-12-24T17:30:00Z")), "2026-12-24");
    assert.equal(expectedReportThrough(new Date("2026-12-25T05:00:00Z")), "2026-12-24");
  });
});

describe("saving a stock report", () => {
  const parsed = parseStockHistoryReport(report("12/23/2026 10:42:17 AM"));
  const file = { id: "file-1", name: "12-23-26 Inventory Stock Status - Flagged.xlsx" };

  it("saves a report whose KeHE timestamp is new, in one insert that never updates", async () => {
    const queries: string[] = [];
    const sql = {
      query: async (text: string) => {
        queries.push(text);
        return [];
      },
    } as unknown as Sql;
    assert.equal(await saveStockReport(sql, "org", parsed, file), "saved");
    assert.equal(queries.length, 2);
    assert.match(queries[1]!, /^INSERT INTO kehe_stock_history/);
    assert.match(queries[1]!, /ON CONFLICT DO NOTHING/);
    assert.doesNotMatch(queries.join(" "), /UPDATE|DELETE/);
  });

  it("skips a report already saved under another file name", async () => {
    const queries: string[] = [];
    const sql = {
      query: async (text: string) => {
        queries.push(text);
        return [{ "?column?": 1 }];
      },
    } as unknown as Sql;
    assert.equal(await saveStockReport(sql, "org", parsed, { ...file, id: "file-2" }), "duplicate");
    assert.equal(queries.length, 1);
  });
});

describe("files the daily job reads", () => {
  const files = [
    { id: "saved", modifiedTime: "2026-12-23T16:00:00Z" },
    { id: "dup", modifiedTime: "2026-12-23T16:00:00Z" },
    { id: "changed", modifiedTime: "2026-12-24T16:00:00Z" },
    { id: "new", modifiedTime: "2026-12-24T16:00:00Z" },
  ];

  it("skips saved files and files already found duplicate or unreadable, but reads one changed in Drive", () => {
    const skipped = new Set(["dup|2026-12-23T16:00:00Z", "changed|2026-12-23T16:00:00Z"]);
    assert.deepEqual(stockFilesToRead(files, new Set(["saved"]), skipped).map((file) => file.id), ["changed", "new"]);
  });

  it("remembers a skipped file with an add-only insert", async () => {
    const queries: string[] = [];
    const sql = { query: async (text: string) => (queries.push(text), []) } as unknown as Sql;
    await recordSkippedStockFile(sql, "org", { id: "x", name: "x.xlsx", modifiedTime: "t" }, "unreadable", "no timestamp");
    assert.match(queries[0]!, /^INSERT INTO kehe_stock_skipped_files/);
    assert.match(queries[0]!, /ON CONFLICT DO NOTHING/);
    assert.doesNotMatch(queries[0]!, /UPDATE|DELETE/);
  });
});
