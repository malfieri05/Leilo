import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHANNEL_COLORS, SERIES_COLORS, seriesPaint } from "@/components/analytics/chart-palette";

describe("chart-palette", () => {
  it("maps channel ids and labels to Direct, DSD, KEHE, and UNFI colors", () => {
    assert.equal(seriesPaint({ id: "kehe", label: "KEHE" }, 0).color, CHANNEL_COLORS.kehe);
    assert.equal(seriesPaint({ id: "Direct", label: "Direct" }, 0).color, CHANNEL_COLORS.direct);
    assert.equal(seriesPaint({ id: "dsd", label: "DSD" }, 0).color, CHANNEL_COLORS.dsd);
    assert.equal(seriesPaint({ id: "UNFI", label: "UNFI" }, 0).color, CHANNEL_COLORS.unfi);
  });

  it("maps account health series", () => {
    assert.equal(seriesPaint({ id: "active", label: "Active" }, 0).color, CHANNEL_COLORS.direct);
    assert.equal(seriesPaint({ id: "at-risk", label: "At risk" }, 0).color, "#d97706");
    assert.equal(seriesPaint({ id: "past", label: "Past" }, 0).color, "#e35c5c");
  });

  it("uses a distinct hue for unknown series, not slate", () => {
    assert.equal(seriesPaint({ id: "other", label: "Other" }, 0).color, SERIES_COLORS[0]);
    assert.equal(seriesPaint({ id: "other", label: "Other" }, 1).color, SERIES_COLORS[1]);
    assert.notEqual(seriesPaint({ id: "sku-1", label: "SKU" }, 0).color, "#0f172a");
  });
});