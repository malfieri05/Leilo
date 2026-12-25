import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  arkWeeks,
  confidenceFor,
  keheMayBeOff,
  movementIntervals,
  onHandLevel,
  receiptKey,
  weeklyMovement,
  type StockPoint,
} from "@/lib/supply/dc-movement";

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

describe("receipt detection", () => {
  it("counts units out with no receipt when on hand falls, even if on PO drops (it may be a cancellation)", () => {
    const [interval] = movementIntervals([point("2026-12-03", 500, 288), point("2026-12-05", 440, 0)]);
    assert.equal(interval!.status, "valid");
    assert.equal(interval!.received, 0);
    assert.equal(interval!.unitsOut, 60);
    assert.equal(interval!.days, 2);
  });

  it("counts a receipt when on hand rises and on PO drops together", () => {
    const [interval] = movementIntervals([point("2026-12-03", 100, 576), point("2026-12-05", 600, 0)]);
    assert.equal(interval!.status, "valid");
    assert.equal(interval!.received, 576);
    assert.equal(interval!.unitsOut, 76);
  });

  it("cannot size an on-hand rise with no PO drop on its own (it is estimated only from measured neighbours)", () => {
    const [interval] = movementIntervals([point("2026-12-03", 100, 0), point("2026-12-05", 300, 0)]);
    assert.equal(interval!.status, "unexplained");
    assert.equal(interval!.unitsOut, null);
  });

  it("cannot size a rise bigger than the PO drop on its own", () => {
    const [interval] = movementIntervals([point("2026-12-03", 100, 300), point("2026-12-05", 500, 100)]);
    assert.equal(interval!.status, "negative");
    assert.equal(interval!.unitsOut, null);
  });

  it("skips an interval with a missing quantity", () => {
    const missing = { ...point("2026-12-05", 0, 0), qtyOnHand: null };
    assert.equal(movementIntervals([point("2026-12-03", 100, 0), missing])[0]!.status, "unexplained");
  });
});

describe("weekly movement and confidence", () => {
  it("estimates an interval whose delivery size is unknown from the nearest measured intervals", () => {
    const points = [
      point("2026-12-03", 700, 0),
      point("2026-12-05", 680, 0), // 20 out
      point("2026-12-07", 900, 0), // rose with no PO drop: estimated
      point("2026-12-09", 880, 300), // 20 out
      point("2026-12-11", 1000, 0), // received 300: 180 out
      point("2026-12-13", 1300, 100), // rose 300 but PO rose too: estimated
    ];
    const intervals = movementIntervals(points);
    assert.deepEqual(intervals.map((interval) => interval.status), ["valid", "estimated", "valid", "valid", "estimated"]);
    // Nearest measured: Dec 3-5 on the left, Dec 7-9 and Dec 9-11 on the right: 220 units over 6 days.
    assert.ok(Math.abs(intervals[1]!.unitsOut! - (220 / 6) * 2) < 1e-9);
    assert.ok(Math.abs(intervals[1]!.received - (220 + (220 / 6) * 2)) < 1e-9);
    // The last one has only measured intervals on its left: Dec 9-11 and Dec 7-9, 200 units over 4 days.
    assert.ok(Math.abs(intervals[4]!.unitsOut! - 100) < 1e-9);
    const movement = weeklyMovement(intervals, "2026-12-13T10:40:00");
    assert.equal(movement.validIntervals, 3);
    assert.equal(movement.estimatedIntervals, 2);
    assert.equal(movement.skippedUnexplained, 0);
    assert.equal(movement.skippedNegative, 0);
    assert.ok(Math.abs(movement.unitsOut - (220 + (220 / 6) * 2 + 100)) < 1e-9);
    assert.equal(movement.days, 10);
    // Estimated intervals do not raise confidence: 3 measured is Low.
    assert.equal(movement.confidence, "Low");
  });

  it("takes no rate from a measured interval more than 28 days away", () => {
    const points = [
      point("2026-09-01", 100, 0),
      point("2026-09-02", 50, 0), // 50 out, three months before
      point("2026-11-20", 60, 0),
      point("2026-11-27", 80, 0),
      point("2026-12-04", 100, 0),
    ];
    const intervals = movementIntervals(points);
    assert.equal(intervals[0]!.status, "valid");
    assert.deepEqual(intervals.slice(2).map((interval) => interval.status), ["unexplained", "unexplained"]);
    assert.equal(weeklyMovement(intervals, "2026-12-04T10:40:00").weekly, null);
  });

  it("still skips an unknown delivery when the row has no measured interval to take a rate from", () => {
    const intervals = movementIntervals([point("2026-12-03", 100, 0), point("2026-12-05", 300, 0), point("2026-12-07", 500, 0)]);
    assert.deepEqual(intervals.map((interval) => interval.status), ["unexplained", "unexplained"]);
    assert.equal(weeklyMovement(intervals, "2026-12-07T10:40:00").weekly, null);
  });

  it("uses only the last 28 days once the history is longer", () => {
    const points = [point("2026-11-01", 1000, 0), point("2026-11-10", 100, 0), point("2026-12-01", 90, 0), point("2026-12-29", 62, 0)];
    const movement = weeklyMovement(movementIntervals(points), "2026-12-29T10:40:00");
    assert.equal(movement.validIntervals, 1);
    assert.equal(movement.unitsOut, 28);
    assert.equal(movement.weekly, 7);
  });

  it("gives no weekly movement when no interval is valid", () => {
    const movement = weeklyMovement(movementIntervals([point("2026-12-03", 1, 0), point("2026-12-05", 9, 0)]), "2026-12-05T10:40:00");
    assert.equal(movement.weekly, null);
  });

  it("rates confidence by valid intervals: 8+ High, 4 to 7 Medium, under 4 Low", () => {
    assert.equal(confidenceFor(8), "High");
    assert.equal(confidenceFor(12), "High");
    assert.equal(confidenceFor(7), "Medium");
    assert.equal(confidenceFor(4), "Medium");
    assert.equal(confidenceFor(3), "Low");
    assert.equal(confidenceFor(0), "Low");
  });

  it("shows No movement instead of dividing by zero", () => {
    assert.equal(arkWeeks(288, 0), "no-movement");
    assert.equal(arkWeeks(288, null), null);
    assert.equal(arkWeeks(300, 100), 3);
    assert.equal(arkWeeks(0, 0), 0);
  });
});

describe("levels and KEHE may be off", () => {
  it("colors by ARK weeks on hand only: red under 2, amber 2 to 4", () => {
    assert.equal(onHandLevel(0), "red");
    assert.equal(onHandLevel(1.9), "red");
    assert.equal(onHandLevel(2), "amber");
    assert.equal(onHandLevel(4), "amber");
    assert.equal(onHandLevel(4.1), "normal");
    assert.equal(onHandLevel("no-movement"), "none");
    assert.equal(onHandLevel(null), "none");
  });

  it("flags more than 30% apart with High or Medium confidence only", () => {
    const base = { onHand: 100, confidence: "High" as const };
    assert.equal(keheMayBeOff({ ...base, arkWeeksOnHand: 6.6, keheWeeksOnHand: 5 }), true);
    assert.equal(keheMayBeOff({ ...base, arkWeeksOnHand: 6.4, keheWeeksOnHand: 5 }), false);
    assert.equal(keheMayBeOff({ ...base, confidence: "Low", arkWeeksOnHand: 20, keheWeeksOnHand: 5 }), false);
    assert.equal(keheMayBeOff({ ...base, arkWeeksOnHand: 20, keheWeeksOnHand: null }), false);
    assert.equal(keheMayBeOff({ ...base, arkWeeksOnHand: 3, keheWeeksOnHand: 0 }), true);
    assert.equal(keheMayBeOff({ ...base, arkWeeksOnHand: "no-movement", keheWeeksOnHand: 5 }), true);
    assert.equal(keheMayBeOff({ ...base, onHand: 0, arkWeeksOnHand: 0, keheWeeksOnHand: 0 }), false);
  });
});

describe("movement from matched KEHE PO deliveries", () => {
  const receipts = (entries: [string, string, boolean, number][]) =>
    new Map(entries.map(([from, to, explained, delivered]) => [receiptKey(`${from}T10:40:00`, `${to}T10:40:00`), { explained, delivered }]));

  it("uses the delivered units as units received, even when On PO stayed flat", () => {
    // On hand 108 -> 900 with On PO flat at 1728: a PO delivered (864) while another was booked.
    const points = [point("2026-12-17", 108, 1728), point("2026-12-19", 900, 1728)];
    const [interval] = movementIntervals(points, receipts([["2026-12-17", "2026-12-19", true, 864]]));
    assert.equal(interval!.status, "valid");
    assert.equal(interval!.received, 864);
    assert.equal(interval!.unitsOut, 72);
    assert.equal(interval!.fromPos, true);
  });

  it("counts a delivery hidden by a fall in on hand", () => {
    const [interval] = movementIntervals([point("2026-12-09", 500, 576), point("2026-12-11", 450, 0)], receipts([["2026-12-09", "2026-12-11", true, 576]]));
    assert.equal(interval!.unitsOut, 626);
    assert.equal(interval!.status, "valid");
  });

  it("falls back to the earlier logic, as an estimate, where the POs do not explain the change", () => {
    const points = [point("2026-12-03", 500, 0), point("2026-12-05", 440, 0), point("2026-12-07", 400, 300)];
    const intervals = movementIntervals(points, receipts([["2026-12-03", "2026-12-05", true, 0], ["2026-12-05", "2026-12-07", false, 0]]));
    assert.deepEqual(intervals.map((interval) => interval.status), ["valid", "estimated"]);
    assert.equal(intervals[1]!.unitsOut, 40);
    assert.equal(intervals[1]!.fallback, true);
    const movement = weeklyMovement(intervals, "2026-12-07T10:40:00");
    assert.equal(movement.validIntervals, 1);
    assert.equal(movement.estimatedIntervals, 1);
  });

  it("does not trust a match that leaves units out negative", () => {
    // Matched as explained with nothing delivered, but on hand rose: the earlier logic takes over.
    const points = [point("2026-12-01", 60, 0), point("2026-12-03", 40, 0), point("2026-12-05", 300, 0)];
    const intervals = movementIntervals(points, receipts([["2026-12-01", "2026-12-03", true, 0], ["2026-12-03", "2026-12-05", true, 0]]));
    assert.equal(intervals[1]!.status, "estimated");
    assert.equal(intervals[1]!.fallback, true);
    assert.equal(intervals[1]!.unitsOut, 20);
  });
});
