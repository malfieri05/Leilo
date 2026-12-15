import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countPods } from "@/lib/sources/kehe-model";
import {
  directOrderPredicate,
  distributorIndustryPredicate,
  isDirectDistributorIndustry,
  resolvedCustomerType,
  resolvedIndustrySql,
  resolvedIndustryType,
  warehouseAccountSql,
} from "@/lib/sources/direct-model";

describe("Direct industry", () => {
  it("keeps distributor Industry Types out of Direct", () => {
    assert.equal(isDirectDistributorIndustry("Independent Distributor"), true);
    assert.equal(isDirectDistributorIndustry(" regional distributor "), true);
    assert.equal(isDirectDistributorIndustry("Mainline Distributor"), true);
    assert.equal(isDirectDistributorIndustry("Smoke Shop Cash and Carry/Distributor"), true);
    assert.equal(isDirectDistributorIndustry("Independent Grocery"), false);
    assert.match(distributorIndustryPredicate(), /independent distributor/);
    assert.match(distributorIndustryPredicate(), /mainline distributor/);
    assert.match(distributorIndustryPredicate(), /smoke shop cash and carry\/distributor/);
    assert.match(directOrderPredicate(), /source = 'hubspot'/);
    assert.match(directOrderPredicate(), /ordering_method = 'Direct'/);
    assert.match(directOrderPredicate(), /NOT \(lower/);
  });

  it("uses the HubSpot company type, then Needs a type", () => {
    assert.equal(resolvedIndustryType("Smoke Shop", "Grocery"), "Grocery");
    assert.equal(resolvedIndustryType("Smoke Shop", "  "), "Smoke Shop");
    assert.equal(resolvedIndustryType(null, "  "), "Needs a type");
    assert.match(resolvedIndustrySql(), /h\.industry_type/);
  });

  it("uses the HubSpot company type, then the account value", () => {
    assert.equal(resolvedCustomerType("Prospect", "Mature Customer"), "Mature Customer");
    assert.equal(resolvedCustomerType("Prospect", null), "Prospect");
    assert.equal(resolvedCustomerType(null, "Past Customer"), "Past Customer");
    assert.equal(resolvedCustomerType("", ""), "");
  });

  it("drops the distributor companies only outside Nationwide", () => {
    assert.equal(warehouseAccountSql("nationwide"), "");
    const sql = warehouseAccountSql("california");
    assert.match(sql, /kehe distributors, llc/);
    assert.match(sql, /kehe distributors llc/);
    assert.match(sql, /'unfi'/);
    assert.match(sql, /rep rally/);
    assert.match(sql, /reprally/);
    assert.doesNotMatch(sql, /\\m/);
    assert.equal(warehouseAccountSql("southeast"), sql);
  });
});

describe("Direct PODs", () => {
  it("counts one retailer and SKU once", () => {
    assert.equal(
      countPods([
        { accountId: "a", sku: "FG-01-RH" },
        { accountId: "a", sku: "FG-01-RH" },
        { accountId: "a", sku: "FG-01-BO" },
        { accountId: null, sku: "FG-01-BO" },
      ]),
      2,
    );
  });
});
