import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveSkuDisplayName, type SkuDisplayMap } from "@/lib/sources/sku-display";

const map: SkuDisplayMap = {
  byDigits: new Map([["850031385009", "Raspberry Hibiscus 12oz Can"]]),
  byKeheEsn: new Map([["FG-12-RH", "Raspberry Hibiscus 12oz Can"]]),
};

describe("resolveSkuDisplayName", () => {
  it("matches UPC digits inside KEHE SKU text", () => {
    const name = resolveSkuDisplayName("Case pack (850031385009)", "", map);
    assert.equal(name, "Raspberry Hibiscus 12oz Can");
  });

  it("prefers a readable product type when the master list has no match", () => {
    const name = resolveSkuDisplayName("999", "Lemon Lime Tonic", map);
    assert.equal(name, "Lemon Lime Tonic");
  });
});