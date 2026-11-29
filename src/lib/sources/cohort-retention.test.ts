import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cohortWindowBounds, repurchaseShares, shiftMonths } from "@/lib/sources/cohort-retention";

describe("first-buy cohort windows", () => {
  it("shifts calendar months and clamps the day", () => {
    assert.equal(shiftMonths("2026-03-31", -1), "2026-02-28");
    assert.equal(shiftMonths("2024-03-31", -12), "2023-03-31");
  });

  it("ends both windows three months before today", () => {
    assert.deepEqual(cohortWindowBounds("2026-11-29", 12), { from: "2025-11-29", to: "2026-08-29" });
    assert.deepEqual(cohortWindowBounds("2026-11-29", 24), { from: "2024-11-29", to: "2026-08-29" });
  });

  it("returns null shares for an empty cohort and rates otherwise", () => {
    assert.deepEqual(repurchaseShares(0, 0, 0), { secondOrMore: null, thirdOrMore: null });
    assert.deepEqual(repurchaseShares(10, 4, 1), { secondOrMore: 0.4, thirdOrMore: 0.1 });
  });
});
