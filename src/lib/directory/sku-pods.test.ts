import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { flavorsOf, skuRole, sortFormats } from "@/lib/directory/sku-pods";

const can = (masterSku: string, flavor: string, format: string) => ({ masterSku, productType: "Cans/RTDs", flavor, format });

describe("POD roles from the SKU crosswalk", () => {
  it("counts a single can and a 4-pack as their flavor, in their format", () => {
    assert.deepEqual(skuRole(can("Pina Colada – Single Can", "Pina Colada", "Single Can")), {
      podFlavors: ["Pina Colada"],
      format: "Single cans",
      otherType: null,
      upsell: false,
    });
    assert.equal(skuRole(can("Lime Margarita – 4-Pack", "Lime Margarita", "4-Pack")).format, "4-packs");
  });

  it("counts active variety packs as their three flavors and suggests them", () => {
    const classic = skuRole(can("Classic Variety", "RH / BO / TM", "Variety Pack"));
    assert.deepEqual(classic.podFlavors, ["Raspberry Hibiscus", "Blackberry Orange", "Tangerine Mango"]);
    assert.equal(classic.format, "Classic Variety");
    assert.equal(classic.upsell, true);
    assert.deepEqual(skuRole(can("Mocktail Variety", "MM / PC / LM", "Variety Pack")).podFlavors, [
      "Moscow Mule",
      "Pina Colada",
      "Lime Margarita",
    ]);
  });

  it("counts retired General Variety as all six flavors, but never as a format or a suggestion", () => {
    const general = skuRole(can("General Variety (72-pack, retired)", "All six flavors", "Variety Pack"));
    assert.equal(general.podFlavors.length, 6);
    assert.equal(general.format, null);
    assert.equal(general.upsell, false);
  });

  it("counts nothing for samplers, flavor-not-reported cans, Luna and unknown variety contents", () => {
    for (const sku of [
      can("Variety Sampler", "Mixed", "Sampler"),
      can("Assorted – Flavor Not Reported (DSD)", "Unknown", "Single Can"),
      can("Luna Sleep – Single Can", "Luna (Blueberry Chamomile)", "Single Can"),
      can("Luna Sleep – 4-Pack", "Luna (Blueberry Chamomile)", "4-Pack"),
    ]) {
      assert.deepEqual(skuRole(sku), { podFlavors: [], format: null, otherType: null, upsell: false }, sku.masterSku);
    }
    const pinaVariety = skuRole(can("Pina Colada Variety (72-pack, retired)", "Mixed", "Variety Pack"));
    assert.deepEqual([pinaVariety.podFlavors, pinaVariety.format, pinaVariety.upsell], [[], null, false]);
  });

  it("lists non-can products by product type and suggests only the configured drink-mix sticks", () => {
    const berry = skuRole({ masterSku: "Drink Mix Berry – Single Stick", productType: "Kava Powders", flavor: "Berry", format: "Drink Mix Stick" });
    assert.deepEqual(berry, { podFlavors: [], format: null, otherType: "Kava Powders", upsell: true });
    const orange = skuRole({ masterSku: "Drink Mix Orange – Single Stick", productType: "Kava Powders", flavor: "Orange", format: "Drink Mix Stick" });
    assert.equal(orange.upsell, false);
    assert.equal(skuRole({ masterSku: "Kava Flakes", productType: "Kava Flakes", flavor: "Unflavored", format: "Flakes" }).otherType, "Kava Flakes");
  });

  it("reads flavor text and orders formats", () => {
    assert.deepEqual(flavorsOf("raspberry hibiscus"), ["Raspberry Hibiscus"]);
    assert.deepEqual(flavorsOf("Mixed"), []);
    assert.deepEqual(flavorsOf("RH / XX"), []);
    assert.deepEqual(sortFormats(["Mocktail Variety", "Single cans", "4-packs", "Single cans"]), [
      "Single cans",
      "4-packs",
      "Mocktail Variety",
    ]);
  });
});
