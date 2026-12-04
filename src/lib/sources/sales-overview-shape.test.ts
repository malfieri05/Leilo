import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeIndustry } from "@/lib/sources/sales-overview-shape";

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
});
