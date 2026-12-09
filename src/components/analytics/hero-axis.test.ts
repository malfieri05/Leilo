import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { heroAxisPlan } from "@/components/analytics/hero-area-chart";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function labels(startYear: number, startMonth: number, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const month = startMonth + index;
    return `${MONTHS[month % 12]} ${startYear + Math.floor(month / 12)}`;
  });
}

describe("heroAxisPlan", () => {
  it("keeps every month in a single year", () => {
    const plan = heroAxisPlan(labels(2026, 0, 12));
    assert.deepEqual(
      plan.text.filter(Boolean),
      MONTHS,
    );
    assert.deepEqual(plan.years, []);
  });

  it("steps all-time months by quarter and marks each year", () => {
    const plan = heroAxisPlan(labels(2024, 0, 24));
    assert.deepEqual(plan.text.filter(Boolean), ["Jan", "Apr", "Jul", "Oct", "Jan", "Apr", "Jul", "Oct"]);
    assert.deepEqual(plan.years, [
      { from: 0, to: 9, label: "2024" },
      { from: 12, to: 21, label: "2025" },
    ]);
  });

  it("keeps a partial first year when all time does not start in January", () => {
    const plan = heroAxisPlan(labels(2023, 11, 15));
    assert.equal(plan.text[0], "Dec");
    assert.equal(plan.text[1], "");
    assert.deepEqual(
      plan.years.map((year) => year.label),
      ["2023", "2024"],
    );
  });
});
