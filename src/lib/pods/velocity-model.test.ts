import assert from "node:assert/strict";
import { test } from "node:test";
import { niceTicks } from "@/components/analytics/nice-ticks";
import { podLineSql } from "@/lib/directory/sku-pods";
import {
  addCells,
  averagePods,
  podClock,
  daysIn,
  kindCell,
  velocityFlavors,
  velocityMonths,
  velocityOf,
  velocityText,
  type VelocityCell,
  type VelocityData,
} from "@/lib/pods/velocity-model";

const cell = (patch: Partial<VelocityCell>): VelocityCell => ({ revenue: 0, units: 0, noUnits: 0, podDays: 0, pods: 0, tooEarly: 0, ...patch });

test("velocity is revenue or units over average active PODs over weeks", () => {
  // 10 PODs active for all 28 days: average 10, 4 weeks.
  const sample = cell({ revenue: 800, units: 200, podDays: 280 });
  assert.equal(averagePods(sample, 28), 10);
  assert.equal(velocityOf(sample, "dollars"), 800 / 10 / 4);
  assert.equal(velocityOf(sample, "units"), 200 / 10 / 4);
});

test("each POD's clock starts at its first order, capped at the 12-full-month window", () => {
  // As of Dec 24, 2026 the window is Dec 1, 2025 to Nov 30, 2026: 365 days.
  assert.deepEqual(podClock("2025-06-10", "2026-12-24"), { established: true, days: 365, countFrom: "2025-12-01", tooEarly: false });
  assert.deepEqual(podClock("2025-12-01", "2026-12-24"), { established: true, days: 365, countFrom: "2025-12-01", tooEarly: false });
  // Started inside the window but over a year ago: capped at the window, and only the window's length of sales counts.
  assert.deepEqual(podClock("2025-12-05", "2026-12-24"), { established: false, days: 365, countFrom: "2025-12-25", tooEarly: false });
  // Four months: its own weeks.
  assert.deepEqual(podClock("2026-08-24", "2026-12-24"), { established: false, days: 122, countFrom: "2026-08-24", tooEarly: false });
  // 45 days: shown, too early. 3 days: at least one week.
  assert.deepEqual(podClock("2026-11-09", "2026-12-24"), { established: false, days: 45, countFrom: "2026-11-09", tooEarly: true });
  assert.deepEqual(podClock("2026-12-21", "2026-12-24"), { established: false, days: 7, countFrom: "2026-12-21", tooEarly: true });
});

test("a POD active for half the period counts as half a POD", () => {
  const sample = cell({ revenue: 100, podDays: 14 });
  assert.equal(averagePods(sample, 28), 0.5);
  assert.equal(velocityOf(sample, "dollars"), 50);
});

test("no active PODs, or missing unit counts, show nothing instead of a guess", () => {
  assert.equal(velocityOf(cell({ revenue: 50 }), "dollars"), null);
  const missing = cell({ revenue: 100, units: 3, noUnits: 40, podDays: 70 });
  assert.equal(velocityOf(missing, "units"), null);
  assert.equal(velocityOf(missing, "dollars"), 10);
  assert.equal(velocityText(null, "units"), "—");
});

test("a kind adds its flavors before dividing", () => {
  const rows: VelocityData["rows"] = [
    { group: "all", kind: "can", item: "A", ...cell({ revenue: 70, podDays: 70 }) },
    { group: "all", kind: "can", item: "B", ...cell({ revenue: 10, podDays: 10 }) },
    { group: "dsd", kind: "can", item: "A", ...cell({ revenue: 999, podDays: 1 }) },
    { group: "all", kind: "powder", item: "Berry", ...cell({ revenue: 999, podDays: 1 }) },
  ];
  assert.deepEqual(kindCell(rows, "all", "can"), cell({ revenue: 80, podDays: 80 }));
  assert.deepEqual(addCells([]), cell({}));
});

test("flavors keep the four products apart, best seller first, and drop ones with no PODs", () => {
  const data = {
    rows: [
      { group: "all", kind: "can", item: "Slow", ...cell({ revenue: 7, podDays: 7 }) },
      { group: "all", kind: "can", item: "Fast", ...cell({ revenue: 14, podDays: 7 }) },
      { group: "all", kind: "can", item: "Gone", ...cell({}) },
      { group: "all", kind: "extract", item: "", ...cell({ revenue: 7, podDays: 7 }) },
    ],
  } as unknown as VelocityData;
  assert.deepEqual(
    velocityFlavors(data).map((group) => [group.kind, group.rows.map((row) => row.item)]),
    [
      ["can", ["Fast", "Slow"]],
      ["extract", [""]],
    ],
  );
});

test("months end with the period's month, cut at the period end", () => {
  const months = velocityMonths("2026-02-10", 3);
  assert.deepEqual(
    months.map((month) => [month.key, month.from, month.to, month.days]),
    [
      ["2025-12", "2025-12-01", "2025-12-31", 31],
      ["2026-01", "2026-01-01", "2026-01-31", 31],
      ["2026-02", "2026-02-01", "2026-02-10", 10],
    ],
  );
  assert.equal(velocityMonths("2026-12-21").length, 12);
  assert.equal(daysIn("2026-01-01", "2026-12-31"), 365);
});

test("unit counts are only added when asked for, so other pages keep the same query", () => {
  const base = { orders: "scoped", orgSlot: "$1", keep: ["loc_id"] };
  assert.doesNotMatch(podLineSql(base), /AS units/);
  assert.match(podLineSql({ ...base, units: true }), /AS units/);
});

test("axis ticks start at zero, are even, and reach the highest value", () => {
  for (const max of [0.7, 5.86, 9782, 219.4, 3, 100]) {
    const ticks = niceTicks(max);
    assert.equal(ticks[0], 0);
    assert.ok(ticks[ticks.length - 1] >= max);
    assert.ok(ticks.length >= 3 && ticks.length <= 6);
  }
  assert.deepEqual(niceTicks(0), [0, 1]);
});
