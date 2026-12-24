import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatWeeks,
  stockFileDate,
  supplyCounts,
  supplyForFlavor,
  supplyLevel,
  supplyRows,
  weeksOfSupply,
  type SupplyInput,
} from "./model";

function input(upc: string, onHand: number, unitsShipped: number, extra: Partial<SupplyInput> = {}): SupplyInput {
  return {
    upc,
    description: `KEHE ${upc}`,
    masterSku: null,
    flavor: null,
    kind: null,
    fourPack: false,
    warehouses: 1,
    warehousesWithStock: 1,
    onHand,
    unitsShipped,
    ...extra,
  };
}

describe("weeks of supply", () => {
  it("divides units on hand by the average weekly units shipped", () => {
    assert.equal(weeksOfSupply(600, 100), 6);
    assert.equal(weeksOfSupply(0, 50), 0);
  });

  it("gives no number when nothing shipped, instead of dividing by zero", () => {
    assert.equal(weeksOfSupply(500, 0), null);
    assert.equal(supplyLevel(null), "no-sales");
  });

  it("is red under 2 weeks, amber from 2 to 4, normal above 4", () => {
    assert.equal(supplyLevel(0), "red");
    assert.equal(supplyLevel(1.99), "red");
    assert.equal(supplyLevel(2), "amber");
    assert.equal(supplyLevel(4), "amber");
    assert.equal(supplyLevel(4.01), "normal");
  });

  it("averages over 8 weeks and sorts lowest first, no recent sales last", () => {
    const rows = supplyRows([
      input("a", 800, 800), // 100 a week → 8 weeks
      input("b", 100, 800), // 1 week
      input("c", 50, 0), // no sales
      input("d", 300, 800), // 3 weeks
    ]);
    assert.deepEqual(
      rows.map((row) => [row.upc, row.weeks, row.level]),
      [
        ["b", 1, "red"],
        ["d", 3, "amber"],
        ["a", 8, "normal"],
        ["c", null, "no-sales"],
      ],
    );
    assert.equal(rows[0].avgWeekly, 100);
    assert.deepEqual(supplyCounts(rows), { red: 1, amber: 1, noSales: 1, total: 4 });
  });

  it("reads the stock date from the KEHE file name", () => {
    assert.equal(stockFileDate("12-21-26 Inventory Stock Status - Flagged.xlsx"), "2026-12-21");
    assert.equal(stockFileDate("1-5-2027 Stock.xlsx"), "2027-01-05");
    assert.equal(stockFileDate("Inventory Stock Status.xlsx"), null);
    assert.equal(stockFileDate(null), null);
  });

  it("formats weeks with one decimal under 10", () => {
    assert.equal(formatWeeks(2.66), "2.7 wk");
    assert.equal(formatWeeks(17.3), "17 wk");
    assert.equal(formatWeeks(null), "No recent sales");
  });

  it("finds a flavor's KEHE SKUs, singles before 4-packs", () => {
    const rows = supplyRows([
      input("4pk", 100, 80, { flavor: "Pina Colada", kind: "can", fourPack: true }),
      input("single", 100, 80, { flavor: "Pina Colada", kind: "can" }),
      input("other", 100, 80, { flavor: "Moscow Mule", kind: "can" }),
    ]);
    assert.deepEqual(
      supplyForFlavor(rows, "Pina Colada", "can").map((row) => row.upc),
      ["single", "4pk"],
    );
  });
});
