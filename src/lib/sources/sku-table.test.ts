import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SkuRow } from "@/lib/sources/sku-overview";
import { filledColumns, matchesSku, skuFlavor, sortSkus } from "@/lib/sources/sku-table";

const sku = (over: Partial<SkuRow>): SkuRow => ({
  catalogKey: "k",
  effectiveDate: null,
  category: "RTD cans",
  itemNumber: null,
  keheEsn: null,
  unitUpc: null,
  caseUpc: null,
  gtin: null,
  ranking: null,
  description: "Leilo Kava Tonic, Lime Margarita",
  innerPack: null,
  masterPack: 12,
  unitSize: "12 FL OZ",
  fobUnit: null,
  fobInner: null,
  fobCase: null,
  deliveredUnit: null,
  deliveredInner: null,
  deliveredCase: null,
  dsdUnit: null,
  dsdInner: null,
  dsdCase: null,
  msrp: null,
  logistics: {},
  isFourPack: false,
  format: "single",
  supplementFactsUrl: null,
  payload: [],
  ...over,
});

describe("SKU Info table", () => {
  it("reads the flavor from the name", () => {
    assert.equal(skuFlavor("Leilo Kava Tonic, Raspberry Hibiscus (4-Pack)"), "Raspberry Hibiscus");
    assert.equal(skuFlavor("Leilo Kava Powder, Lemon Lime Sticks"), "Lemon Lime");
    assert.equal(skuFlavor("Leilo sampler"), null);
  });

  it("sorts numbers as numbers and keeps blanks last both ways", () => {
    const rows = [sku({ catalogKey: "a", dsdUnit: 8.36 }), sku({ catalogKey: "b" }), sku({ catalogKey: "c", dsdUnit: 10 })];
    const keys = (dir: "asc" | "desc") => sortSkus(rows, { key: "dsdUnit", dir }).map((row) => row.catalogKey).join("");
    assert.equal(keys("asc"), "acb");
    assert.equal(keys("desc"), "cab");
    assert.equal(sortSkus(rows, null), rows);
  });

  it("finds a UPC with or without dashes", () => {
    const row = sku({ unitUpc: "8-50031-38565-8" });
    assert.ok(matchesSku(row, "8-50031-38565"));
    assert.ok(matchesSku(row, "85003138565"));
    assert.ok(matchesSku(row, "lime"));
    assert.ok(!matchesSku(row, "85003199999"));
  });

  it("leaves out columns the price list has nothing for", () => {
    const keys = filledColumns([sku({}), sku({ msrp: 4.99 })]).map((column) => column.key);
    assert.ok(keys.includes("msrp"));
    assert.ok(!keys.includes("item") && !keys.includes("dsdUnit"));
  });
});
