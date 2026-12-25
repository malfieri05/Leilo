import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { industryMonthlyPerLocation, mergeIndustry } from "@/lib/sources/sales-overview-shape";

const emptyStatus = { byId: new Map<string, string>(), byNameKey: new Map<string, string>() };

describe("sales overview industry mix", () => {
  it("drops distributor industries and shares the rest", () => {
    const rows = mergeIndustry(
      [
        { industry: "Mainline Distributor", accounts: 2 },
        { industry: "Kava Bars", accounts: 4 },
      ],
      [
        { industry: "Mainline Distributor", revenue: 100 },
        { industry: "Regional Distributor", revenue: 50 },
        { industry: "Kava Bars", revenue: 50 },
      ],
      { total: 0, names: [] },
      emptyStatus,
    );
    assert.deepEqual(
      rows.map((row) => row.type),
      ["Kava Bars"],
    );
    assert.equal(rows[0]?.share, 1);
    assert.equal(rows[0]?.revenue, 50);
  });

  it("drops types with no period revenue and sorts Needs a type with the money", () => {
    const rows = mergeIndustry(
      [
        { industry: "", accounts: 9000 },
        { industry: "Kava Bars", accounts: 4 },
      ],
      [
        { industry: "", revenue: 5 },
        { industry: "Kava Bars", revenue: 50 },
        { industry: "Liquor Store", revenue: 0 },
      ],
      { total: 1, names: [{ id: "1", name: "Native Grocery" }] },
      emptyStatus,
    );
    assert.deepEqual(
      rows.map((row) => row.type),
      ["Kava Bars", "Needs a type"],
    );
    assert.equal(rows[1]?.blankTotal, 1);
    assert.equal(rows[1]?.blankNames[0]?.name, "Native Grocery");
  });

  it("averages monthly revenue per location, keeps all-too-early types last and drops distributors", () => {
    const rows = industryMonthlyPerLocation([
      { industry: "Liquor Store", locations: 10, monthly: 300, too_early: 1, aov: 120 },
      { industry: "Mainline Distributor", locations: 2, monthly: 9000, aov: 4000 },
      { industry: "", locations: 3, monthly: 50, aov: 25 },
      { industry: "Cafe/Coffee Shop", locations: 4, monthly: null, too_early: 4, aov: 10 },
      { industry: "Gym", locations: 0, monthly: null, aov: 0 },
    ]);
    assert.deepEqual(
      rows.map((row) => [row.type, row.monthly, row.tooEarly, row.aov]),
      [
        ["Liquor Store", 300, 1, 120],
        ["Needs a type", 50, 0, 25],
        ["Cafe/Coffee Shop", null, 4, 10],
      ],
    );
  });
});
