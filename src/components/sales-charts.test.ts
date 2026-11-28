import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { industryChartSlices } from "@/components/industry-chart-slices";

describe("industryChartSlices", () => {
  it("drops zero-revenue rows and groups long tails into Other", () => {
    const rows = Array.from({ length: 10 }, (_, index) => ({
      type: `Type ${index}`,
      revenue: 100 - index * 5,
      share: 0.1 - index * 0.005,
    }));
    rows[3].revenue = 0;
    const slices = industryChartSlices(rows);
    assert.equal(slices.length, 8);
    assert.equal(slices[slices.length - 1]?.label, "Other");
    assert.ok(slices[0].color.length > 0);
  });

  it("uses neutral gray for Needs a type", () => {
    const slices = industryChartSlices([{ type: "Needs a type", revenue: 500, share: 0.5 }]);
    assert.equal(slices[0]?.color, "#d4d4d8");
  });
});