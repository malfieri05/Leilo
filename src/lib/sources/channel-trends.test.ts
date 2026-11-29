import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { trendRange } from "@/lib/sources/channel-trends";
import type { ResolvedPeriod } from "@/lib/sources/sales-overview-model";

const period = (overrides: Partial<ResolvedPeriod>): ResolvedPeriod => ({
  key: "ytd",
  label: "Year to date",
  from: "2026-01-01",
  to: "2026-11-29",
  compareFrom: null,
  compareTo: null,
  ...overrides,
});

describe("channel trend range", () => {
  it("uses the selected period when dates are set", () => {
    assert.deepEqual(trendRange(period({}), "2026-11-29"), {
      from: "2026-01-01",
      to: "2026-11-29",
      grain: "month",
    });
  });

  it("caps all time at 36 monthly buckets", () => {
    const range = trendRange(period({ key: "all", from: null, to: null, label: "All time" }), "2026-11-29");
    assert.equal(range.to, "2026-11-29");
    assert.equal(range.grain, "month");
    assert.equal(range.from, "2023-12-29");
  });
});
