import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addDays } from "@/lib/sources/sales-overview-model";
import {
  accountDetailsBreakout,
  daysBetween,
  isWinBack,
  reorderCheckpointRates,
  shiftMonths,
  winBackBreakout,
} from "@/lib/sources/cohort-retention";

describe("shiftMonths", () => {
  it("shifts calendar months and clamps the day", () => {
    assert.equal(shiftMonths("2026-03-31", -1), "2026-02-28");
    assert.equal(shiftMonths("2024-03-31", -12), "2023-03-31");
  });
});

describe("win-back", () => {
  const today = "2026-12-04";

  it("keeps 1–2 order retailers whose last order is inside the past year and older than 90 days", () => {
    assert.equal(isWinBack(1, addDays(today, -91), today), true);
    assert.equal(isWinBack(2, addDays(today, -365), today), true);
    assert.equal(isWinBack(1, addDays(today, -90), today), false);
    assert.equal(isWinBack(1, addDays(today, -366), today), false);
    assert.equal(isWinBack(3, addDays(today, -120), today), false);
  });

  it("splits buyers by industry and by most-recent channel", () => {
    const report = winBackBreakout(
      [
        { industry: "Kava Bars", channel: "Direct", lifetimeOrders: 1, lastOrder: addDays(today, -100) },
        { industry: "Kava Bars", channel: "KEHE", lifetimeOrders: 5, lastOrder: addDays(today, -10) },
        { industry: "Independent Grocery", channel: "DSD", lifetimeOrders: 2, lastOrder: addDays(today, -200) },
      ],
      today,
    );
    assert.equal(report.winBack, 2);
    assert.equal(report.buyers, 3);
    assert.deepEqual(
      report.rows.map((row) => [row.group, row.winBack, row.buyers]),
      [
        ["Kava Bars", 1, 2],
        ["Independent Grocery", 1, 1],
        ["Direct", 1, 1],
        ["KEHE", 0, 1],
        ["DSD", 1, 1],
        ["UNFI", 0, 0],
      ],
    );
  });
});

describe("account details breakout", () => {
  it("rolls period revenue and locations by industry and channel", () => {
    const report = accountDetailsBreakout([
      { industry: "Kava Bars", channel: "Direct", revenue: 100 },
      { industry: "Kava Bars", channel: "KEHE", revenue: 50 },
      { industry: "Independent Grocery", channel: "UNFI", revenue: 50 },
    ]);
    assert.equal(report.totalRevenue, 200);
    assert.equal(report.locations, 3);
    assert.deepEqual(
      report.rows.filter((row) => row.kind === "industry").map((row) => [row.group, row.revenue, row.locations, row.share]),
      [
        ["Kava Bars", 150, 2, 0.75],
        ["Independent Grocery", 50, 1, 0.25],
      ],
    );
  });

  it("sums door counts when rows are already rolled to a parent", () => {
    const report = accountDetailsBreakout([
      { industry: "Natural Chain Grocery", channel: "KEHE", revenue: 500, locations: 400 },
      { industry: "Kava Bars", channel: "Direct", revenue: 100, locations: 1 },
    ]);
    assert.equal(report.locations, 401);
    assert.equal(report.rows.find((row) => row.group === "Natural Chain Grocery")?.locations, 400);
  });
});

describe("reorder checkpoints", () => {
  it("counts a day-45 reorder from 60 on for every account old enough for the furthest filled day", () => {
    const today = "2027-06-01";
    const rates = reorderCheckpointRates(
      [
        { firstOrder: "2026-01-01", secondOrder: "2026-02-15" },
        { firstOrder: "2026-04-12", secondOrder: null },
      ],
      today,
    );
    const byDay = Object.fromEntries(rates.map((rate) => [rate.days, rate]));
    assert.equal(daysBetween("2026-01-01", "2026-02-15"), 45);
    assert.deepEqual([byDay[30].eligible, byDay[30].reordered, byDay[30].rate], [2, 0, 0]);
    assert.deepEqual([byDay[60].eligible, byDay[60].reordered, byDay[60].rate], [2, 1, 0.5]);
    assert.deepEqual([byDay[90].eligible, byDay[90].reordered, byDay[90].rate], [2, 1, 0.5]);
    assert.deepEqual([byDay[180].eligible, byDay[180].reordered, byDay[180].rate], [2, 1, 0.5]);
    assert.deepEqual([byDay[240].eligible, byDay[240].reordered, byDay[240].rate], [2, 1, 0.5]);
    assert.deepEqual([byDay[360].eligible, byDay[360].reordered, byDay[360].rate], [2, 1, 0.5]);
  });

  it("does not let a later day fall below an earlier one when newer accounts reordered faster", () => {
    const today = "2026-12-07";
    const rates = reorderCheckpointRates(
      [
        { firstOrder: "2026-01-01", secondOrder: "2026-02-10" },
        { firstOrder: "2026-01-15", secondOrder: null },
        { firstOrder: "2026-08-01", secondOrder: "2026-08-20" },
      ],
      today,
    );
    const byDay = Object.fromEntries(rates.map((rate) => [rate.days, rate]));
    assert.equal(daysBetween("2026-01-01", today) >= 240, true);
    assert.equal(daysBetween("2026-08-01", today) < 180, true);
    assert.equal(byDay[360].rate, null);
    assert.equal(byDay[180].rate, 0.5);
    assert.equal(byDay[30].rate, 0);
    assert.equal(byDay[60].rate, 0.5);
    assert.equal(byDay[90].rate, 0.5);
    assert.equal(byDay[240].rate, 0.5);
    let previous = 0;
    for (const rate of rates) {
      if (rate.rate == null) continue;
      assert.equal(rate.rate >= previous, true);
      previous = rate.rate;
    }
  });
});
