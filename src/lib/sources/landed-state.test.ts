import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  accountStateCodeBackfillSql,
  companyStateSql,
  directLandedStateSql,
  directRegionSql,
  normalizeStateCode,
  orderShipStateCodeBackfillSql,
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
  it("reads Direct from the stored ship state before the company", () => {
    assert.match(directLandedStateSql(), /NULLIF\(o\.ship_state_code, ''\)/);
    assert.match(directLandedStateSql(), /NULLIF\(a\.state_code, ''\)/);
    assert.doesNotMatch(directLandedStateSql(), /ark_state_code/);
  });

  it("reads a store from the stored company state", () => {
    const sql = storeRegionSql("california", []);
    assert.match(sql, /NULLIF\(a\.state_code, ''\)/);
    assert.doesNotMatch(sql, /ship_state_code/);
    assert.doesNotMatch(sql, /ark_state_code/);
    assert.match(sql, /\$1/);
  });

  it("puts ship-to Direct and through orders in one regional predicate", () => {
    const params: unknown[] = ["org"];
    const sql = overviewLandedSql("southeast", params);
    assert.match(sql, /o\.ship_state_code/);
    assert.match(sql, /NOT \(lower/);
    assert.match(sql, /ordering_method = 'KEHE'/);
    assert.match(sql, /ordering_method = 'DSD'/);
    assert.match(sql, /ordering_method = 'UNFI'/);
    assert.match(sql, /direction = 'through'/);
    assert.doesNotMatch(sql, /direction = 'to'/);
    assert.doesNotMatch(sql, /ark_state_code/);
    assert.equal(overviewLandedSql("nationwide", []), "");
    assert.deepEqual(params.slice(1), ["FL", "GA", "SC", "NC", "MS", "TN", "AL"]);
  });

  it("leaves nationwide unfiltered", () => {
    assert.equal(directRegionSql("nationwide", []), "");
    assert.equal(companyStateSql("a").includes("state_code"), true);
  });

  it("backfills with ark_state_code and leaves every other column alone", () => {
    assert.match(accountStateCodeBackfillSql, /ark_state_code\(region\)/);
    assert.match(accountStateCodeBackfillSql, /ark_state_code\(substring\(address from/);
    assert.match(orderShipStateCodeBackfillSql, /ark_state_code\(ship_region\)/);
    assert.match(accountStateCodeBackfillSql, /WHERE state_code IS NULL/);
    assert.match(orderShipStateCodeBackfillSql, /WHERE ship_state_code IS NULL/);
    assert.doesNotMatch(accountStateCodeBackfillSql, /updated_at/);
    assert.doesNotMatch(orderShipStateCodeBackfillSql, /updated_at/);
  });
});
