import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { startingFitRule } from "@/config/product-fit";
import {
  canonicalFitConfig,
  cleanFitConfig,
  fitRow,
  fitTable,
  fittingKinds,
  notShownReason,
  opportunityReason,
  STARTING_FIT_CONFIG,
  type FitConfig,
} from "@/lib/product-fit/model";
import type { PodKind } from "@/lib/pods/events";

const asOf = "2026-12-21";
const recent = "2026-12-01";

/** `active` locations of one Industry Type that ordered recently; the first `buyers` of them bought `kind` this year. */
function group(industry: string | null, active: number, buyers: Partial<Record<PodKind, number>> = {}) {
  return Array.from({ length: active }, (_, index) => ({
    industry,
    lastOrder: recent,
    items: [
      { kind: "can" as const, last: recent },
      ...(Object.entries(buyers) as [PodKind, number][]).filter(([, n]) => index < n).map(([kind]) => ({ kind, last: recent })),
    ],
  }));
}

const config = (rules: FitConfig["rules"] = {}, settings = STARTING_FIT_CONFIG.settings): FitConfig => ({ rules, settings });

describe("starting rules", () => {
  it("match HubSpot Industry Type values without case, and anything else is Auto", () => {
    assert.equal(startingFitRule("Kava Bars", "extract"), "always");
    assert.equal(startingFitRule("natural chain grocery", "powder"), "auto");
    assert.equal(startingFitRule("Natural Chain Grocery", "extract"), "never");
    assert.equal(startingFitRule("Liquor Store", "powder"), "never");
    assert.equal(startingFitRule("Smoke/Head Shop", "flakes"), "auto");
    assert.equal(startingFitRule("Manufacturer", "can"), "auto");
    assert.equal(startingFitRule("", "can"), "auto");
  });
});

describe("product fit", () => {
  it("Always is a fit and Never is not, whatever the adoption", () => {
    const table = fitTable([...group("Test", 20, { extract: 20 })], asOf, config({ Test: { powder: "always", extract: "never" } }));
    const row = fitRow(table, "Test")!;
    assert.equal(row.cells.powder.fit, true);
    assert.equal(row.cells.powder.reason, "always");
    assert.equal(row.cells.powder.adoption, 0);
    assert.equal(row.cells.extract.fit, false);
    assert.equal(row.cells.extract.reason, "never");
    assert.equal(row.cells.extract.adoption, 1);
  });

  it("Auto is a fit at the threshold and not just under it", () => {
    const at = fitRow(fitTable(group("Shop", 20, { powder: 3 }), asOf, config()), "Shop")!.cells.powder;
    assert.equal(at.adoption, 0.15);
    assert.equal(at.fit, true);
    assert.equal(at.reason, "adopted");
    const under = fitRow(fitTable(group("Shop", 21, { powder: 3 }), asOf, config()), "Shop")!.cells.powder;
    assert.equal(under.fit, false);
    assert.equal(under.reason, "below");
  });

  it("Auto needs the minimum number of active locations", () => {
    const nine = fitRow(fitTable(group("Shop", 9, { powder: 9 }), asOf, config()), "Shop")!.cells.powder;
    assert.equal(nine.fit, false);
    assert.equal(nine.reason, "few");
    const ten = fitRow(fitTable(group("Shop", 10, { powder: 2 }), asOf, config()), "Shop")!.cells.powder;
    assert.equal(ten.fit, true);
  });

  it("uses the settings for the threshold and the minimum", () => {
    const table = fitTable(group("Shop", 5, { powder: 2 }), asOf, config({}, { minAdoption: 0.5, minActive: 5 }));
    assert.equal(fitRow(table, "Shop")!.cells.powder.reason, "below");
    const lower = fitTable(group("Shop", 5, { powder: 2 }), asOf, config({}, { minAdoption: 0.4, minActive: 5 }));
    assert.equal(fitRow(lower, "Shop")!.cells.powder.fit, true);
  });

  it("compares a blank Industry Type against all active locations", () => {
    const locations = [...group("A", 10, { powder: 10 }), ...group("B", 10), ...group(null, 2), ...group("  ", 1)];
    const table = fitTable(locations, asOf, config());
    const blank = fitRow(table, null)!;
    assert.equal(fitRow(table, "  "), blank);
    assert.equal(blank.cells.powder.active, 23);
    assert.equal(blank.cells.powder.buyers, 10);
    assert.equal(blank.cells.powder.fit, true);
    assert.equal(table.rows.at(-1)!.industry, "");
  });

  it("always has a blank row, even with no such locations", () => {
    const table = fitTable(group("A", 3), asOf, config());
    assert.deepEqual(
      table.rows.map((row) => row.industry),
      ["A", ""],
    );
  });

  it("counts only active locations, and only buying in the last 12 months", () => {
    const locations = [
      ...group("Shop", 10),
      // Not active: last order more than 90 days ago. Not counted at all.
      { industry: "Shop", lastOrder: "2026-09-01", items: [{ kind: "powder" as const, last: "2026-09-01" }] },
      // Active, but bought powder 13 months ago: not a buyer.
      { industry: "Shop", lastOrder: recent, items: [{ kind: "powder" as const, last: "2025-11-01" }] },
      // Bought on the 365th day back: a buyer.
      { industry: "Shop", lastOrder: recent, items: [{ kind: "powder" as const, last: "2025-12-22" }] },
    ];
    const cell = fitRow(fitTable(locations, asOf, config()), "Shop")!.cells.powder;
    assert.equal(cell.active, 12);
    assert.equal(cell.buyers, 1);
  });

  it("keeps only the never-ordered types that fit, with reasons", () => {
    const table = fitTable([...group("Kava Bars", 12, { extract: 5 }), ...group("Liquor Store", 12, { powder: 12 })], asOf, config());
    assert.deepEqual(fittingKinds(["powder", "extract", "flakes"], "Kava Bars", table), ["powder", "extract", "flakes"]);
    assert.deepEqual(fittingKinds(["powder", "extract"], "Liquor Store", table), []);
    assert.deepEqual(fittingKinds(["powder"], "Unknown type", table), []);
    const bar = fitRow(table, "Kava Bars")!;
    assert.equal(opportunityReason(bar.cells.extract, "Kava Bars"), "marked as a fit");
    const auto = fitTable(group("Shop", 20, { extract: 8 }), asOf, config());
    assert.equal(opportunityReason(fitRow(auto, "Shop")!.cells.extract, "Shop"), "40% of Shop stores carry it");
    const liquor = fitRow(table, "Liquor Store")!;
    assert.equal(notShownReason(liquor.cells.extract, "Liquor Store", table.settings), "not a fit for Liquor Store");
    assert.equal(
      notShownReason(fitRow(auto, "Shop")!.cells.powder, "Shop", auto.settings),
      "no Shop stores carry it",
    );
  });

  it("reads a stored config safely", () => {
    const clean = cleanFitConfig({
      rules: { " Kava Bars ": { can: "never", powder: "sometimes", gum: "always" }, Bad: null },
      settings: { minAdoption: 2, minActive: 0 },
    });
    assert.deepEqual(clean, { rules: { "Kava Bars": { can: "never" } }, settings: STARTING_FIT_CONFIG.settings });
    assert.deepEqual(cleanFitConfig(null), STARTING_FIT_CONFIG);
  });

  it("puts the same rules in one order, so the cache finds them", () => {
    const a = canonicalFitConfig({ rules: { "Kava Bars": { extract: "never", powder: "always" }, "C-Stores": { can: "auto" } }, settings: { minActive: 10, minAdoption: 0.15 } });
    const b = canonicalFitConfig({ rules: { "C-Stores": { can: "auto" }, "Kava Bars": { powder: "always", extract: "never" } }, settings: { minAdoption: 0.15, minActive: 10 } });
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.deepEqual(Object.keys(a.rules), ["C-Stores", "Kava Bars"]);
    assert.deepEqual(Object.keys(a.rules["Kava Bars"]), ["powder", "extract"]);
  });
});
