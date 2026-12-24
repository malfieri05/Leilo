import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { movementIntervals, type StockPoint } from "@/lib/supply/dc-movement";
import { buildDcSupply } from "@/lib/supply/dc-supply";
import { history } from "@/lib/supply/dc-supply-fixture";
import { dailyUnitsOut, methodCheck, percentDifference } from "@/lib/supply/method-check";

function point(day: string, stamp: string, onHand: number): StockPoint {
  return { reportDate: day, keheTimestamp: stamp, qtyOnHand: onHand, qtyOnPo: 0, weeksOnHand: 4, weeksOnPo: 0 };
}

describe("daily units out", () => {
  it("spreads each valid interval evenly over its days and fills skipped time with the weekly rate", () => {
    const intervals = movementIntervals([
      point("2026-12-05", "2026-12-05T00:00:00", 140),
      point("2026-12-07", "2026-12-07T00:00:00", 0),
      point("2026-12-08", "2026-12-08T00:00:00", 50),
    ]);
    const byDay = dailyUnitsOut(intervals, 7);
    assert.equal(byDay.get("2026-12-05"), 70);
    assert.equal(byDay.get("2026-12-06"), 70);
    assert.equal(byDay.get("2026-12-07"), 1);
  });
});

describe("network method check", () => {
  const rows = history();
  const report = buildDcSupply(rows);
  const check = methodCheck(rows, [
    { upc: "850031385009", weekEnding: "2026-12-12", units: 120 },
    { upc: "850031385009", weekEnding: "2026-12-05", units: 999 },
    { upc: "999999999999", weekEnding: "2026-12-12", units: 50 },
  ], report.rows);

  it("compares only sales weeks the history fully covers, and only UPCs in the stock reports", () => {
    assert.deepEqual(check.weeks.map((week) => week.weekEnding), ["2026-12-12"]);
    assert.equal(check.actual, 120);
    assert.ok(Math.abs(check.ark - 98) < 1e-6);
    assert.equal(check.salesThrough, "2026-12-12");
    const pina = check.bySku.find((row) => row.upc === "850031385009")!;
    assert.equal(pina.actual, 120);
  });

  it("works out the % difference against what shipped", () => {
    assert.ok(Math.abs(percentDifference(98, 120)! - -22 / 120) < 1e-9);
    assert.equal(percentDifference(5, 0), null);
  });

  it("shows no week when the stock history does not cover a whole sales week", () => {
    const short = rows.filter((row) => row.reportDate <= "2026-12-09");
    assert.deepEqual(methodCheck(short, [{ upc: "850031385009", weekEnding: "2026-12-12", units: 120 }], report.rows).weeks, []);
  });
});
