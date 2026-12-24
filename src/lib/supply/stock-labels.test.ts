import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isKeheDataError, isNoMovement, noMovementStreak, streakLabel, type StockPoint } from "@/lib/supply/stock-labels";

function point(day: string, onHand: number, onPo: number, weeksOnHand = 4, weeksOnPo = 0): StockPoint {
  return {
    reportDate: day,
    keheTimestamp: `${day}T10:40:00`,
    qtyOnHand: onHand,
    qtyOnPo: onPo,
    weeksOnHand,
    weeksOnPo,
  };
}

describe("No movement and KEHE data error labels", () => {
  it("is No movement with units on hand and zero weeks on hand and on PO", () => {
    assert.equal(isNoMovement({ qtyOnHand: 288, weeksOnHand: 0, weeksOnPo: 0 }), true);
    assert.equal(isNoMovement({ qtyOnHand: 0, weeksOnHand: 0, weeksOnPo: 0 }), false);
    assert.equal(isNoMovement({ qtyOnHand: 288, weeksOnHand: 0, weeksOnPo: 2 }), false);
  });

  it("is a KEHE data error when weeks on hand equals quantity on hand", () => {
    assert.equal(isKeheDataError({ qtyOnHand: 250, weeksOnHand: 250 }), true);
    assert.equal(isKeheDataError({ qtyOnHand: 0, weeksOnHand: 0 }), false);
    assert.equal(isKeheDataError({ qtyOnHand: 250, weeksOnHand: 25 }), false);
    assert.equal(isNoMovement({ qtyOnHand: 250, weeksOnHand: 250, weeksOnPo: 0 }), false);
  });

  it("measures the streak back to the first report of the run, and says when it reaches the start of history", () => {
    const series = [point("2026-12-03", 288, 0, 0, 0), point("2026-12-05", 288, 0, 0, 0), point("2026-12-07", 288, 0, 0, 0)];
    assert.deepEqual(noMovementStreak(series, "2026-12-03"), { since: "2026-12-03", days: 4, atLeast: true });
    const broken = [point("2026-12-03", 288, 0, 3, 0), ...series.slice(1)];
    assert.deepEqual(noMovementStreak(broken, "2026-12-03"), { since: "2026-12-05", days: 2, atLeast: false });
  });

  it("ends a streak at a report without the row, and lets a data error report pass", () => {
    const gap = [point("2026-12-03", 288, 0, 0, 0), null, point("2026-12-07", 288, 0, 0, 0)];
    assert.deepEqual(noMovementStreak(gap, "2026-12-03"), { since: "2026-12-07", days: 0, atLeast: false });
    const error = [point("2026-12-03", 288, 0, 0, 0), point("2026-12-05", 288, 0, 288, 0), point("2026-12-07", 288, 0, 0, 0)];
    assert.deepEqual(noMovementStreak(error, "2026-12-03"), { since: "2026-12-03", days: 4, atLeast: true });
    assert.equal(noMovementStreak([point("2026-12-03", 288, 0, 4, 0)], "2026-12-03"), null);
    // A data error on the first report: the streak may be older than Dec 5, so it says "since at least".
    const errorFirst = [point("2026-12-03", 288, 0, 288, 0), point("2026-12-05", 288, 0, 0, 0), point("2026-12-07", 288, 0, 0, 0)];
    assert.deepEqual(noMovementStreak(errorFirst, "2026-12-03"), { since: "2026-12-05", days: 2, atLeast: true });
  });

  it("labels 30+ days and 90+ days (at risk of KEHE discontinuation)", () => {
    assert.equal(streakLabel({ since: "2026-12-03", days: 29, atLeast: true }), "No movement");
    assert.equal(streakLabel({ since: "2026-12-03", days: 30, atLeast: true }), "No movement 30+ days");
    assert.equal(streakLabel({ since: "2026-09-03", days: 89, atLeast: false }), "No movement 30+ days");
    assert.equal(streakLabel({ since: "2026-09-03", days: 90, atLeast: false }), "At risk of KEHE discontinuation");
    const days = Array.from({ length: 46 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 8, 1 + index * 2)).toISOString().slice(0, 10);
      return point(date, 96, 0, 0, 0);
    });
    const streak = noMovementStreak(days, "2026-09-01")!;
    assert.equal(streak.days, 90);
    assert.equal(streakLabel(streak), "At risk of KEHE discontinuation");
  });
});
