import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DISTRIBUTOR_INDUSTRY_TYPES, distributorIndustrySql, isDistributorIndustry } from "@/config/distributor-industries";
import { NEW_CUSTOMER_EXCLUDED_INDUSTRIES } from "@/config/new-customers";
import { isGapExcludedIndustry } from "@/lib/pod-gaps/load";

describe("distributor Industry Types", () => {
  it("covers all five distributor and sub-distributor types", () => {
    assert.deepEqual([...DISTRIBUTOR_INDUSTRY_TYPES].sort(), [
      "Independent Distributor",
      "Mainline Distributor",
      "Regional Distributor",
      "Smoke Shop Cash and Carry/Distributor",
      "Sub-Distributor",
    ]);
  });

  it("matches without case or spaces, and never a blank or a retail type", () => {
    assert.equal(isDistributorIndustry("Sub-Distributor"), true);
    assert.equal(isDistributorIndustry("  sub-distributor "), true);
    assert.equal(isDistributorIndustry("REGIONAL DISTRIBUTOR"), true);
    assert.equal(isDistributorIndustry("Smoke Shop"), false);
    assert.equal(isDistributorIndustry("Kava Bar"), false);
    assert.equal(isDistributorIndustry(""), false);
    assert.equal(isDistributorIndustry(null), false);
    assert.equal(isDistributorIndustry(undefined), false);
  });

  it("is the one list New Customers and POD Gaps use too", () => {
    assert.equal(NEW_CUSTOMER_EXCLUDED_INDUSTRIES, DISTRIBUTOR_INDUSTRY_TYPES);
    for (const type of DISTRIBUTOR_INDUSTRY_TYPES) assert.equal(isGapExcludedIndustry(type), true);
  });

  it("builds the same check in SQL, lower-cased, false when blank", () => {
    const sql = distributorIndustrySql("x.industry");
    assert.match(sql, /lower\(btrim\(COALESCE\(x\.industry, ''\)\)\) IN \(/);
    for (const type of DISTRIBUTOR_INDUSTRY_TYPES) assert.ok(sql.includes(`'${type.toLowerCase()}'`), type);
  });
});
