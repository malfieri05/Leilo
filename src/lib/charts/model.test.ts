import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cohortBuckets,
  cohortGrain,
  foldCohorts,
  locationFlow,
  monthsBetween,
  shadeBreaks,
  shadeOf,
  type Spell,
} from "@/lib/charts/model";
import { MAP_HEIGHT, MAP_WIDTH, outlinePath, projectUs } from "@/lib/charts/us-projection";

const spell = (gained: string, lost: string, first = true): Spell => ({ first, gained, lost });

describe("new vs lost locations", () => {
  const months = monthsBetween("2026-01-01", "2026-03-20");

  it("cuts the first and last month to the period", () => {
    assert.deepEqual(
      months.map((month) => [month.key, month.from, month.to]),
      [
        ["2026-01", "2026-01-01", "2026-01-31"],
        ["2026-02", "2026-02-01", "2026-02-28"],
        ["2026-03", "2026-03-01", "2026-03-20"],
      ],
    );
    assert.deepEqual(monthsBetween("2025-12-15", "2026-01-02").map((month) => month.from), ["2025-12-15", "2026-01-01"]);
  });

  it("starts where the last month ended, and start + new + reactivated - lost = end", () => {
    const flow = locationFlow(
      [
        spell("2025-08-01", "2026-01-28"),
        spell("2026-02-10", "2026-08-09", false),
        spell("2025-12-01", "2026-02-01"),
        spell("2026-01-05", "2026-07-04"),
        spell("2026-03-20", "2026-09-16"),
        spell("2026-03-21", "2026-09-17"),
      ],
      months,
    );
    assert.deepEqual(
      flow.map(({ start, added, back, lost, end }) => [start, added, back, lost, end]),
      [
        [2, 1, 0, 1, 2],
        [2, 0, 1, 1, 2],
        [2, 1, 0, 0, 3],
      ],
    );
    for (const [index, month] of flow.entries()) {
      assert.equal(month.start + month.added + month.back - month.lost, month.end);
      if (index) assert.equal(month.start, flow[index - 1].end);
    }
  });

  it("counts a location lost on the first day of a month in that month", () => {
    const [january, february] = locationFlow([spell("2025-08-05", "2026-02-01")], months);
    assert.equal(january.end, 1);
    assert.deepEqual([february.start, february.lost, february.end], [1, 1, 0]);
  });
});

describe("cohort chart", () => {
  it("picks weeks, months or quarters by the length of the period", () => {
    assert.equal(cohortGrain("2026-12-01", "2026-12-21"), "week");
    assert.equal(cohortGrain("2026-01-01", "2026-12-21"), "month");
    assert.equal(cohortGrain("2022-08-10", "2026-12-21"), "quarter");
  });

  it("covers every day of the period with no gaps", () => {
    assert.deepEqual(cohortBuckets("2026-12-02", "2026-12-15", "week").map((bucket) => bucket.key), [
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
    assert.deepEqual(cohortBuckets("2025-11-20", "2026-01-02", "month").map((bucket) => bucket.label), [
      "Nov 2025",
      "Dec 2025",
      "Jan 2026",
    ]);
    assert.deepEqual(cohortBuckets("2025-11-20", "2026-04-02", "quarter").map((bucket) => bucket.label), [
      "Q4 2025",
      "Q1 2026",
      "Q2 2026",
    ]);
  });

  it("folds older quarters into one band without losing revenue or accounts", () => {
    const rows = Array.from({ length: 12 }, (_, index) => ({
      quarter: `${2024 + Math.floor(index / 4)}-Q${(index % 4) + 1}`,
      accounts: index + 1,
      active: index,
      revenue: [index * 10, 5],
    }));
    const bands = foldCohorts(rows);
    assert.equal(bands.length, 8);
    assert.equal(bands[0].label, "Before Q2 2025");
    assert.equal(
      bands.reduce((sum, band) => sum + band.accounts, 0),
      78,
    );
    assert.deepEqual(
      [0, 1].map((at) => bands.reduce((sum, band) => sum + band.revenue[at], 0)),
      [660, 60],
    );
    assert.equal(foldCohorts(rows.slice(0, 8)).length, 8);
  });
});

describe("state map", () => {
  it("shades with rising, readable steps and leaves states without orders blank", () => {
    const values = [0, 120, 450, 900, 2300, 5100, 18_000, 26_000, 88_000, 1_200_000];
    const breaks = shadeBreaks(values);
    assert.deepEqual(breaks, [...breaks].sort((a, b) => a - b));
    assert.equal(new Set(breaks).size, breaks.length);
    assert.equal(shadeOf(0, breaks), -1);
    assert.equal(shadeOf(1_200_000, breaks), breaks.length - 1);
    for (const value of values.slice(1)) assert.ok(shadeOf(value, breaks) >= 0);
    assert.deepEqual(shadeBreaks([0, 0]), []);
    assert.deepEqual(shadeBreaks([3]), [0, 3]);
  });

  it("keeps every corner of the country on the canvas", () => {
    for (const [lng, lat, state] of [
      [-124.7, 48.4, "WA"],
      [-67, 44.8, "ME"],
      [-80.1, 25.2, "FL"],
      [-117.1, 32.5, "CA"],
      [-156.8, 71.3, "AK"],
      [-176.6, 51.9, "AK"],
      [-155.7, 18.9, "HI"],
    ] as const) {
      const [x, y] = projectUs(lng, lat, state);
      assert.ok(x > 0 && x < MAP_WIDTH && y > 0 && y < MAP_HEIGHT, `${state} at ${x}, ${y}`);
    }
  });

  it("drops the border between two neighbors in one territory", () => {
    const box = (from: number, to: number) => ({
      geometry: { type: "Polygon", coordinates: [[[from, 40], [to, 40], [to, 42], [from, 42], [from, 40]]] },
    });
    const edges = (path: string) => path.split("M").length - 1;
    assert.equal(edges(outlinePath([box(-100, -98)])), 4);
    assert.equal(edges(outlinePath([box(-100, -98), box(-98, -96)])), 6);
  });
});
