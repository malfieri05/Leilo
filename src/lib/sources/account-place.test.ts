import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accountCityState } from "@/lib/sources/account-place";
import { normalizeIndustryType } from "@/lib/sources/industry-label";

describe("account place", () => {
  it("reads city and state from address and region", () => {
    const parsed = accountCityState("1617 4th St SW, Cullman, AL 35055", "AL");
    assert.equal(parsed.city, "Cullman");
    assert.equal(parsed.state, "AL");
  });
});

describe("industry label", () => {
  it("normalizes common grocery labels", () => {
    assert.equal(normalizeIndustryType("independent grocery"), "Independent Grocery");
    assert.equal(normalizeIndustryType(""), "Needs a type");
  });
});