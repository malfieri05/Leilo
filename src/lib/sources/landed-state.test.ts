import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  companyStateSql,
  directLandedStateSql,
  directRegionSql,
  normalizeStateCode,
  overviewLandedSql,
  storeRegionSql,
} from "@/lib/sources/landed-state";

describe("normalizeStateCode", () => {
  it("keeps a two-letter code and maps a full name", () => {
    assert.equal(normalizeStateCode("ca"), "CA");
    assert.equal(normalizeStateCode("California"), "CA");
    assert.equal(normalizeStateCode("North Carolina"), "NC");
    assert.equal(normalizeStateCode("CA 94612"), "CA");
  });

  it("drops a blank or unknown value", () => {
    assert.equal(normalizeStateCode("  "), null);
    assert.equal(normalizeStateCode("Somewhere"), null);
  });
});

describe("landed state SQL", () => {
  it("reads Direct from the order shipping state before the company", () => {
    assert.match(directLandedStateSql(), /ark_state_code\(o\.ship_region\)/);
    assert.match(directLandedStateSql(), /ark_state_code\(a\.region\)/);
  });

  it("reads a store from the company, not the order shipping state", () => {
    const sql = storeRegionSql("california", []);
    assert.match(sql, /ark_state_code\(a\.region\)/);
    assert.doesNotMatch(sql, /ship_region/);
    assert.match(sql, /\$1/);
  });

  it("puts ship-to Direct and through orders in one regional predicate", () => {
    const params: unknown[] = ["org"];
    const sql = overviewLandedSql("southeast", params);
    assert.match(sql, /o\.ship_region/);
    assert.match(sql, /direction = 'through'/);
    assert.doesNotMatch(sql, /direction = 'to'/);
    assert.deepEqual(params.slice(1), ["FL", "GA", "SC", "NC", "MS", "TN", "AL"]);
  });

  it("leaves nationwide unfiltered", () => {
    assert.equal(directRegionSql("nationwide", []), "");
    assert.equal(companyStateSql("a").includes("ark_state_code"), true);
  });
});
