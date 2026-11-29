import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupStockHistory } from "@/lib/sources/kehe-stock-history";

describe("KEHE stock history", () => {
  it("keeps the fullest SKUs from the newest pull and their earlier points", () => {
    const series = groupStockHistory(
      [
        row("2026-11-01", "A", "111", 2, 1),
        row("2026-11-15", "A", "111", 4, 2),
        row("2026-11-15", "A", "222", 1, 0),
      ],
      1,
    );
    assert.equal(series.length, 1);
    assert.equal(series[0]?.upc, "111");
    assert.equal(series[0]?.points.length, 2);
    assert.equal(series[0]?.points[1]?.weeksOnHand, 4);
    assert.equal(series[0]?.points[1]?.weeksOnPo, 2);
  });
});

function row(capturedAt: string, dcCode: string, upc: string, weeksOnHand: number, weeksOnPo: number) {
  return {
    capturedAt,
    dcCode,
    dcName: dcCode,
    upc,
    description: upc,
    weeksOnHand,
    weeksOnPo,
    qtyOnHand: weeksOnHand * 10,
    qtyOnPo: weeksOnPo * 10,
  };
}
