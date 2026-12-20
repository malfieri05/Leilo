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

  it("uses the can color for a flavor and gives a mixed pack a palette color no flavor is using", () => {
    const slices = industryChartSlices([
      { type: "Lime Margarita – Single Can", revenue: 40, share: 0.4 },
      { type: "Piña Colada – 4-Pack", revenue: 30, share: 0.3 },
      { type: "Classic Variety", revenue: 30, share: 0.3 },
    ]);
    assert.equal(slices[0]?.color, "#9CC57A");
    assert.equal(slices[1]?.color, "#F2D98A");
    assert.equal(slices[2]?.color, "#b9a7d6");
  });

  it("never repeats a color between a mixed pack and a flavor, whichever is larger", () => {
    const types = ["Classic Variety", "Tropical Variety", "Lime Margarita", "Raspberry Hibiscus", "Sampler", "Blackberry Orange", "Gift Box"];
    for (const order of [types, [...types].reverse()]) {
      const slices = industryChartSlices(order.map((type, index) => ({ type, revenue: 100 - index, share: 0.1 })));
      assert.equal(new Set(slices.map((slice) => slice.color.toLowerCase())).size, types.length);
    }
  });

  it("keeps five extra named rows when the slice cap is raised", () => {
    const rows = Array.from({ length: 15 }, (_, index) => ({
      type: `Type ${index}`,
      revenue: 150 - index * 5,
      share: 0.1,
    }));
    const slices = industryChartSlices(rows, 13);
    assert.equal(slices.length, 13);
    assert.equal(slices[11]?.label, "Type 11");
    assert.equal(slices[12]?.label, "Other");
  });

  it("uses neutral gray for Needs a type", () => {
    const slices = industryChartSlices([{ type: "Needs a type", revenue: 500, share: 0.5 }]);
    assert.equal(slices[0]?.color, "#d4d4d8");
  });
});