import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { salesHref } from "@/lib/sales-channel";
import {
  currentQuarterStart,
  headerPeriodLabel,
  parseSalesQuery,
  quarterEnd,
  quarterOf,
  quarterStart,
  quarterYears,
} from "@/lib/sources/sales-overview-model";
import { trendGrain } from "@/lib/sources/trend-buckets";

const NOW = new Date("2026-11-21T20:00:00Z");

describe("quarter periods", () => {
  it("knows each calendar quarter's first and last day", () => {
    assert.equal(quarterStart(2025, "q1"), "2025-01-01");
    assert.equal(quarterEnd(2025, "q1"), "2025-03-31");
    assert.equal(quarterStart(2025, "q2"), "2025-04-01");
    assert.equal(quarterEnd(2025, "q2"), "2025-06-30");
    assert.equal(quarterEnd(2025, "q3"), "2025-09-30");
    assert.equal(quarterEnd(2025, "q4"), "2025-12-31");
    assert.equal(quarterOf("2026-11-21"), "q4");
    assert.equal(quarterOf("2026-03-31"), "q1");
    assert.equal(quarterOf("2026-04-01"), "q2");
    assert.equal(currentQuarterStart("2026-08-15"), "2026-07-01");
  });

  it("puts the four quarters of a year back together with no gap or overlap", () => {
    for (const year of [2023, 2024, 2025]) {
      const spans = (["q1", "q2", "q3", "q4"] as const).map((q) => parseSalesQuery({ range: q, year: String(year) }, NOW).period);
      assert.equal(spans[0].from, `${year}-01-01`);
      assert.equal(spans[3].to, `${year}-12-31`);
      for (let i = 1; i < 4; i += 1) {
        const dayAfter = new Date(`${spans[i - 1].to}T00:00:00Z`);
        dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
        assert.equal(spans[i].from, dayAfter.toISOString().slice(0, 10));
      }
    }
  });

  it("compares a past quarter with the same quarter a year earlier", () => {
    const { query, period } = parseSalesQuery({ range: "q2", year: "2025" }, NOW);
    assert.equal(query.year, 2025);
    assert.equal(period.label, "Q2 2025");
    assert.equal(period.from, "2025-04-01");
    assert.equal(period.to, "2025-06-30");
    assert.equal(period.compareFrom, "2024-04-01");
    assert.equal(period.compareTo, "2024-06-30");
  });

  it("compares Q1 of a leap year with Q1 of the year before", () => {
    const { period } = parseSalesQuery({ range: "q1", year: "2025" }, NOW);
    assert.equal(period.compareTo, "2024-03-31");
    const leap = parseSalesQuery({ range: "q1", year: "2024" }, NOW).period;
    assert.equal(leap.compareFrom, "2023-01-01");
    assert.equal(leap.compareTo, "2023-03-31");
  });

  it("stops the running quarter at today, the same dates as QTD and as a custom range", () => {
    const q4 = parseSalesQuery({ range: "q4" }, NOW).period;
    const qtd = parseSalesQuery({ range: "qtd" }, NOW).period;
    const custom = parseSalesQuery({ range: "custom", from: "2026-10-01", to: "2026-11-21" }, NOW).period;
    for (const period of [q4, qtd]) {
      assert.equal(period.from, custom.from);
      assert.equal(period.to, custom.to);
      assert.equal(period.compareFrom, custom.compareFrom);
      assert.equal(period.compareTo, custom.compareTo);
    }
    assert.equal(qtd.label, "QTD");
    assert.equal(q4.label, "Q4 2026");
  });

  it("uses the current year when the year is missing, bad or out of range", () => {
    assert.equal(parseSalesQuery({ range: "q1" }, NOW).query.year, 2026);
    assert.equal(parseSalesQuery({ range: "q1", year: "abc" }, NOW).query.year, 2026);
    assert.equal(parseSalesQuery({ range: "q1", year: "2019" }, NOW).query.year, 2026);
    assert.equal(parseSalesQuery({ range: "q1", year: "2031" }, NOW).query.year, 2026);
    assert.equal(parseSalesQuery({ range: "ytd", year: "2025" }, NOW).query.year, null);
  });

  it("opens the current quarter for a quarter that has not started", () => {
    const early = new Date("2026-02-10T20:00:00Z");
    const { query, period } = parseSalesQuery({ range: "q3" }, early);
    assert.equal(query.range, "qtd");
    assert.equal(period.from, "2026-01-01");
    assert.equal(period.to, "2026-02-10");
  });

  it("keeps the quarter and year in links and drops the year from other periods", () => {
    const { query } = parseSalesQuery({ range: "q3", year: "2025", region: "california" }, NOW);
    assert.equal(salesHref(query), "/sales?region=california&range=q3&year=2025");
    assert.equal(salesHref(query, { range: "ytd" }), "/sales?region=california");
    assert.equal(salesHref(parseSalesQuery({ range: "qtd" }, NOW).query), "/sales?range=qtd");
  });

  it("charts a full quarter by month and a quarter's first month by week", () => {
    const q2 = parseSalesQuery({ range: "q2", year: "2025" }, NOW).period;
    assert.equal(trendGrain(q2), "month");
    const earlyQtd = parseSalesQuery({ range: "qtd" }, new Date("2026-10-20T20:00:00Z")).period;
    assert.equal(trendGrain(earlyQtd), "week");
    assert.equal(headerPeriodLabel(q2), "Q2 2025");
  });

  it("offers every year since the first order, newest first", () => {
    assert.deepEqual(quarterYears("2026-11-21"), [2026, 2025, 2024, 2023, 2022]);
  });
});
