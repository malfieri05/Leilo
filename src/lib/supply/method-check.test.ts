import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { movementIntervals, type StockPoint } from "@/lib/supply/dc-movement";
import { buildDcSupply } from "@/lib/supply/dc-supply";
import { history } from "@/lib/supply/dc-supply-fixture";
import { dailyUnitsOut, methodCheck, percentDifference, saturdayOf } from "@/lib/supply/method-check";

function point(day: string, stamp: string, onHand: number): StockPoint {
  return { reportDate: day, keheTimestamp: stamp, qtyOnHand: onHand, qtyOnPo: 0, weeksOnHand: 4, weeksOnPo: 0 };
}

describe("daily units out", () => {
  it("spreads measured and estimated units over their days and fills skipped time with the weekly rate", () => {
    const intervals = movementIntervals([
      point("2026-12-05", "2026-12-05T00:00:00", 140),
      point("2026-12-07", "2026-12-07T00:00:00", 0),
      point("2026-12-08", "2026-12-08T00:00:00", 50),
    ]);
    // Dec 7 to 8 rose with no PO drop: estimated at the measured 70 a day.
    const byDay = dailyUnitsOut(intervals, 7);
    assert.equal(byDay.get("2026-12-05"), 70);
    assert.equal(byDay.get("2026-12-06"), 70);
    assert.equal(byDay.get("2026-12-07"), 70);
    // A skipped interval (no usable quantity) uses the weekly rate instead: 7 a week is 1 a day.
    const skipped = movementIntervals([
      point("2026-12-05", "2026-12-05T00:00:00", 140),
      point("2026-12-07", "2026-12-07T00:00:00", 0),
      { ...point("2026-12-08", "2026-12-08T00:00:00", 0), qtyOnHand: null },
    ]);
    assert.equal(dailyUnitsOut(skipped, 7).get("2026-12-07"), 1);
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

  it("moves a mid-week ship date to its Saturday, so no day is counted twice", () => {
    assert.equal(saturdayOf("2026-12-09"), "2026-12-12");
    assert.equal(saturdayOf("2026-12-12"), "2026-12-12");
    assert.equal(saturdayOf("2026-12-13"), "2026-12-19");
    const midWeek = methodCheck(
      rows,
      [
        { upc: "850031385009", weekEnding: "2026-12-12", units: 100 },
        { upc: "850031385009", weekEnding: "2026-12-09", units: 20 },
      ],
      report.rows,
    );
    assert.deepEqual(midWeek.weeks.map((week) => week.weekEnding), ["2026-12-12"]);
    assert.equal(midWeek.actual, 120);
    assert.ok(Math.abs(midWeek.ark - 98) < 1e-6);
  });

  it("adds ARK units only for UPCs it also counts shipments for", () => {
    const berryOnly = report.rows.filter((row) => row.upc !== "850031385009");
    const narrowed = methodCheck(rows, [{ upc: "850031385009", weekEnding: "2026-12-12", units: 120 }], berryOnly);
    assert.equal(narrowed.ark, 0);
    assert.equal(narrowed.actual, 0);
  });
});
