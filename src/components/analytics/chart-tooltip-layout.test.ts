import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveTooltipPosition } from "@/components/analytics/chart-tooltip-layout";

describe("resolveTooltipPosition", () => {
  it("centers on the anchor and stays inside the viewport", () => {
    const pos = resolveTooltipPosition({
      anchorX: 20,
      anchorY: 400,
      tooltipWidth: 200,
      tooltipHeight: 100,
      viewportWidth: 400,
      viewportHeight: 800,
    });
    assert.ok(pos.left >= 12);
    assert.ok(pos.left + 200 <= 400 - 12);
  });

  it("places above the point when there is room", () => {
    const pos = resolveTooltipPosition({
      anchorX: 200,
      anchorY: 400,
      tooltipWidth: 180,
      tooltipHeight: 80,
      viewportWidth: 800,
      viewportHeight: 800,
    });
    assert.equal(pos.placement, "above");
    assert.ok(pos.top < 400);
    assert.equal(pos.left, 200 - 90);
  });

  it("keeps an end-aligned card on the list side of the row", () => {
    const pos = resolveTooltipPosition({
      anchorX: 500,
      anchorY: 300,
      flipY: 332,
      tooltipWidth: 240,
      tooltipHeight: 90,
      viewportWidth: 900,
      viewportHeight: 800,
      align: "end",
    });
    assert.equal(pos.placement, "above");
    assert.equal(pos.left + 240, 500);
    assert.ok(pos.top + 90 <= 300);
  });

  it("flips below when there is no room above", () => {
    const pos = resolveTooltipPosition({
      anchorX: 200,
      anchorY: 40,
      tooltipWidth: 180,
      tooltipHeight: 120,
      viewportWidth: 400,
      viewportHeight: 800,
    });
    assert.equal(pos.placement, "below");
    assert.ok(pos.top >= 40);
  });
});