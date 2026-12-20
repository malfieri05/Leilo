import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHANNEL_COLORS, SERIES_COLORS, seriesColors, seriesPaint } from "@/components/analytics/chart-palette";

describe("chart-palette", () => {
  it("maps channel ids and labels to Direct, DSD, KEHE, and UNFI colors", () => {
    assert.equal(seriesPaint({ id: "kehe", label: "KEHE" }, 0).color, CHANNEL_COLORS.kehe);
    assert.equal(seriesPaint({ id: "Direct", label: "Direct" }, 0).color, CHANNEL_COLORS.direct);
    assert.equal(seriesPaint({ id: "dsd", label: "DSD" }, 0).color, CHANNEL_COLORS.dsd);
    assert.equal(seriesPaint({ id: "UNFI", label: "UNFI" }, 0).color, CHANNEL_COLORS.unfi);
  });

  it("maps account health series", () => {
    assert.equal(seriesPaint({ id: "active", label: "Active" }, 0).color, CHANNEL_COLORS.direct);
    assert.equal(seriesPaint({ id: "at-risk", label: "At risk" }, 0).color, "#e89b5e");
    assert.equal(seriesPaint({ id: "past", label: "Past" }, 0).color, "#e68a8a");
  });

  it("paints a SKU with its can color, including another pack size of the same flavor", () => {
    assert.equal(seriesPaint({ id: "Raspberry Hibiscus – Single Can", label: "Raspberry Hibiscus – Single Can" }, 3).color, "#F3B5B0");
    assert.equal(seriesPaint({ id: "Raspberry Hibiscus – 4-Pack", label: "Raspberry Hibiscus – 4-Pack" }, 0).color, "#F3B5B0");
    assert.equal(seriesPaint({ id: "Blackberry Orange", label: "Blackberry Orange" }, 0).color, "#B9A7D6");
    assert.equal(seriesPaint({ id: "Drink Mix Berry", label: "Drink Mix Berry – Single Stick" }, 1).color, "#9D8CC0");
    assert.equal(seriesPaint({ id: "Pina Colada Variety", label: "Pina Colada Variety" }, 0).color, SERIES_COLORS[0]);
  });

  it("never gives Other or a mixed pack a color another series is using", () => {
    const names = ["Raspberry Hibiscus", "Blackberry Orange", "Lime Margarita", "Pina Colada", "Tangerine Mango", "Classic Variety", "Other"];
    for (const order of [names, [...names].reverse()]) {
      const colors = seriesColors(order.map((name) => ({ id: name, label: name })));
      assert.equal(colors.get("Pina Colada"), "#F2D98A");
      assert.equal(new Set([...colors.values()].map((color) => color.toLowerCase())).size, names.length);
    }
  });

  it("uses a distinct hue for unknown series, not slate", () => {
    assert.equal(seriesPaint({ id: "other", label: "Other" }, 0).color, SERIES_COLORS[0]);
    assert.equal(seriesPaint({ id: "other", label: "Other" }, 1).color, SERIES_COLORS[1]);
    assert.notEqual(seriesPaint({ id: "sku-1", label: "SKU" }, 0).color, "#0f172a");
  });
});