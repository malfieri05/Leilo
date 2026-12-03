import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compactCount,
  compactCurrency,
  formatCount,
  formatCurrency,
  formatMetricValue,
} from "@/components/analytics/chart-format";

describe("chart-format", () => {
  it("formats currency like the legacy trend chart", () => {
    assert.equal(formatCurrency(1234), "$1,234");
    assert.equal(formatCurrency(0), "$0");
  });

  it("formats counts with grouping", () => {
    assert.equal(formatCount(1234.8), "1,235");
  });

  it("compacts large currency values", () => {
    assert.equal(compactCurrency(1_500_000), "$1.5M");
    assert.equal(compactCurrency(12_000), "$12k");
    assert.equal(compactCurrency(2_500), "$2.5k");
    assert.equal(compactCurrency(400), "$400");
  });

  it("compacts large counts", () => {
    assert.equal(compactCount(2_500_000), "2.5M");
    assert.equal(compactCount(15_000), "15k");
    assert.equal(compactCount(999), "999");
  });

  it("formatMetricValue switches on metric", () => {
    assert.equal(formatMetricValue(100, "currency"), "$100");
    assert.equal(formatMetricValue(100, "count"), "100");
  });
});