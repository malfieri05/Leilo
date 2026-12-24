import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assignPartnerColors, PARTNER_COLORS, partnerGapKm, type ColorablePartner } from "@/lib/dsd/partner-colors";
import { parseDistributorTerritory } from "@/lib/dsd/territory-states";

const partner = (id: string, lat: number | null, lng: number | null, states: string[] = []): ColorablePartner => ({
  id,
  name: id,
  lat,
  lng,
  states,
  counties: [],
  metros: [],
});

/** Relative luminance and HSL hue, to keep yellow and pale colors out of the palette. */
function rgb(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function hue(hex: string) {
  const [r, g, b] = rgb(hex) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe("DSD partner colors", () => {
  it("has no yellow and nothing pale", () => {
    for (const color of PARTNER_COLORS) {
      const h = hue(color);
      assert.ok(h < 40 || h > 75, `${color} is yellow (hue ${Math.round(h)})`);
      // Contrast of at least 3:1 against a white map.
      assert.ok(1.05 / (luminance(color) + 0.05) >= 3, `${color} is too pale`);
    }
    assert.equal(new Set(PARTNER_COLORS).size, PARTNER_COLORS.length);
  });

  it("gives neighbors different colors (LAD and John Lenore, NYC partners)", () => {
    const colors = assignPartnerColors([
      partner("LAD", 34.0, -118.2),
      partner("John Lenore", 32.72, -117.12),
      partner("Gold Coast", 40.71, -73.87),
      partner("Botanical Channel", 40.83, -73.39),
      partner("SD Suppliers", 40.16, -74.93),
    ]);
    assert.notEqual(colors.get("LAD"), colors.get("John Lenore"));
    const nyc = new Set(["Gold Coast", "Botanical Channel", "SD Suppliers"].map((id) => colors.get(id)));
    assert.equal(nyc.size, 3);
  });

  it("reuses a color only far away", () => {
    const colors = assignPartnerColors([partner("A", 34.0, -118.2), partner("B", 40.71, -73.87)]);
    assert.equal(colors.get("A"), colors.get("B"));
  });

  it("treats partners covering the same state as neighbors, and a statewide partner as reaching its border", () => {
    assert.equal(partnerGapKm(partner("Mexcor", 25.9, -80.4, ["FL"]), partner("My Beverage", 27.9, -82.7, ["FL"])), 0);
    const alabev = partner("Alabev", 33.45, -86.85, ["AL"]);
    const mexcor = partner("Mexcor", 25.9, -80.4, ["FL"]);
    const colors = assignPartnerColors([alabev, mexcor]);
    assert.notEqual(colors.get("Alabev"), colors.get("Mexcor"));
  });

  it("is the same whatever order the partners arrive in", () => {
    const list = [partner("C", 34, -118), partner("A", 34.1, -118.1), partner("B", 34.2, -118.2)];
    assert.deepEqual([...assignPartnerColors(list)].sort(), [...assignPartnerColors([...list].reverse())].sort());
  });
});

describe("NYC boroughs in a territory", () => {
  it("reads Brooklyn, Queens and Manhattan as Kings, Queens and New York counties", () => {
    const parsed = parseDistributorTerritory(
      "Brooklyn, Queens and Manhattan, New York (per signed Oct 2022 agreement). Agreement: exclusive right to distribute",
    );
    assert.deepEqual(parsed.states, []);
    assert.deepEqual(parsed.counties.map((county) => `${county.state}:${county.name}`).sort(), [
      "NY:Kings",
      "NY:New York",
      "NY:Queens",
    ]);
  });

  it("keeps counties named in the same sentence as a borough", () => {
    const keys = (text: string) =>
      parseDistributorTerritory(text).counties.map((county) => `${county.state}:${county.name}`).sort();
    assert.deepEqual(keys("Nassau and Suffolk Counties, Queens, NY"), ["NY:Nassau", "NY:Queens", "NY:Suffolk"]);
    assert.deepEqual(keys("Westchester County and the Bronx, NY"), ["NY:Bronx", "NY:Westchester"]);
  });
});
