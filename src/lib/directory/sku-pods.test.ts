import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { skuRole, sortFormats, splitPodFlavors, type CrosswalkSkuInput } from "@/lib/directory/sku-pods";

const sku = (over: Partial<CrosswalkSkuInput> & { masterSku: string }): CrosswalkSkuInput => ({
  productType: "Cans/RTDs",
  format: "Single Can",
  podFlavors: [],
  podType: "",
  status: "Active",
  ...over,
});

describe("POD roles from the crosswalk sheet's POD flavors, POD type and Status", () => {
  it("counts a single can and a 4-pack as their flavor, in their format", () => {
    assert.deepEqual(
      skuRole(sku({ masterSku: "Pina Colada – Single Can", podFlavors: ["Pina Colada"], podType: "Can" })),
      { podFlavors: ["Pina Colada"], podType: "Can", format: "Single cans", otherType: null, unreportedCans: false, upsell: true },
    );
    const pack = skuRole(sku({ masterSku: "Lime Margarita – 4-Pack", format: "4-Pack", podFlavors: ["Lime Margarita"], podType: "Can" }));
    assert.equal(pack.format, "4-packs");
  });

  it("names an active variety pack's format after its Master SKU and credits every flavor in it", () => {
    const classic = skuRole(
      sku({
        masterSku: "Classic Variety",
        format: "Variety Pack",
        podFlavors: ["Raspberry Hibiscus", "Blackberry Orange", "Tangerine Mango"],
        podType: "Can",
      }),
    );
    assert.equal(classic.podFlavors.length, 3);
    assert.equal(classic.format, "Classic Variety");
    assert.equal(classic.upsell, true);
  });

  it("keeps a retired pack's flavors but never shows or suggests it as a format", () => {
    const leilo = skuRole(
      sku({
        masterSku: "Leilo Variety (72-pack, retired)",
        format: "Variety Pack",
        podFlavors: ["A", "B", "C", "D", "E", "F"],
        podType: "Can",
        status: "Retired",
      }),
    );
    assert.deepEqual([leilo.podFlavors.length, leilo.podType, leilo.format, leilo.upsell], [6, "Can", null, false]);
  });

  it("counts drink-mix sticks as drink-mix PODs", () => {
    const berry = skuRole(
      sku({
        masterSku: "Drink Mix Berry – Single Stick",
        productType: "Kava Powders",
        format: "Drink Mix Stick",
        podFlavors: ["Berry"],
        podType: "Drink mix",
      }),
    );
    assert.deepEqual([berry.podType, berry.format, berry.otherType, berry.upsell], ["Drink mix", "Kava powder sticks", null, true]);
  });

  it("marks active cans with no flavors as unreported, and lists other active products by type", () => {
    const assorted = skuRole(sku({ masterSku: "Assorted – Flavor Not Reported (DSD)" }));
    assert.deepEqual([assorted.podFlavors, assorted.unreportedCans, assorted.otherType, assorted.format], [[], true, null, null]);
    const flakes = skuRole(sku({ masterSku: "Kava Flakes", productType: "Kava Flakes", format: "Flakes" }));
    assert.deepEqual([flakes.otherType, flakes.unreportedCans, flakes.upsell], ["Kava Flakes", false, false]);
  });

  it("counts nothing for samples, non-product lines and retired items with no flavors", () => {
    for (const row of [
      sku({ masterSku: "Variety Sampler", status: "Sample" }),
      sku({ masterSku: "Kava Shots – Sampler/Bundle", productType: "Kava Shots", status: "Sample" }),
      sku({ masterSku: "— (not a product SKU)", productType: "", status: "Non-product" }),
      sku({ masterSku: "Luna Sleep – Single Can", status: "Retired" }),
    ]) {
      assert.deepEqual(
        skuRole(row),
        { podFlavors: [], podType: null, format: null, otherType: null, unreportedCans: false, upsell: false },
        row.masterSku,
      );
    }
  });

  it("ignores flavors with no POD type, and reads the type in any case", () => {
    assert.deepEqual(skuRole(sku({ masterSku: "X", podFlavors: ["Berry"], podType: "" })).podFlavors, []);
    assert.equal(skuRole(sku({ masterSku: "Y", podFlavors: ["Berry"], podType: "drink MIX" })).podType, "Drink mix");
  });

  it("splits POD flavors on semicolons and orders formats", () => {
    assert.deepEqual(splitPodFlavors(" Moscow Mule; Pina Colada ;;Lime Margarita;Pina Colada"), [
      "Moscow Mule",
      "Pina Colada",
      "Lime Margarita",
    ]);
    assert.deepEqual(splitPodFlavors(""), []);
    assert.deepEqual(sortFormats(["Kava powder sticks", "Mocktail Variety", "Single cans", "4-packs", "Single cans", "Zeta"]), [
      "Single cans",
      "4-packs",
      "Mocktail Variety",
      "Kava powder sticks",
      "Zeta",
    ]);
  });
});
