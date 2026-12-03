import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bucketChangeLabel } from "@/components/revenue-trend-chart";

describe("bucketChangeLabel", () => {
  it("compares against the prior year", () => {
    assert.equal(bucketChangeLabel(110, 100), "+10% vs prior year");
    assert.equal(bucketChangeLabel(90, 100), "-10% vs prior year");
    assert.equal(bucketChangeLabel(50, 0), "No prior year");
    assert.equal(bucketChangeLabel(0, 0), null);
  });
});
