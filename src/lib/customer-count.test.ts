import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countActive } from "@/lib/customer-count";

describe("active customer count", () => {
  const doors = [
    { customerType: "key" as const, region: "CA" },
    { customerType: "mature" as const, region: "FL" },
    { customerType: "new" as const, region: "CA" },
    { customerType: "at-risk" as const, region: "GA" },
    { customerType: "past" as const, region: "CA" },
    { customerType: null, region: "CA" },
  ];

  it("counts Key, Mature, New and At Risk locations, never Past or untyped", () => {
    const all = countActive(doors, "nationwide", "2026-12-25");
    assert.equal(all.locations, 4);
    assert.deepEqual(all.byType, { key: 1, mature: 1, new: 1, "at-risk": 1 });
  });

  it("keeps a territory's states only", () => {
    assert.equal(countActive(doors, "california", "2026-12-25").locations, 2);
    assert.equal(countActive(doors, "southeast", "2026-12-25").locations, 2);
  });
});
