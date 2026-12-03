import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { priorYearBucket, trendPointsFromMap } from "@/lib/sources/trend-buckets";

describe("prior year trend buckets", () => {
  it("shifts monthly buckets by one calendar year", () => {
    assert.equal(priorYearBucket("2026-11-01", "month"), "2025-11-01");
    assert.equal(priorYearBucket("2026-01-01", "month"), "2025-01-01");
  });

  it("shifts weekly buckets by 52 weeks", () => {
    assert.equal(priorYearBucket("2026-03-02", "week"), "2025-03-03");
  });

  it("attaches last year's value without adding last year to the spine", () => {
    const byBucket = new Map([
      ["2025-11-01", 200],
      ["2026-11-01", 100],
    ]);
    const points = trendPointsFromMap(["2026-11-01"], byBucket, "month");
    assert.equal(points.length, 1);
    assert.equal(points[0]?.value, 100);
    assert.equal(points[0]?.priorYearValue, 200);
    assert.match(points[0]?.label ?? "", /Nov 2026/);
  });
});
