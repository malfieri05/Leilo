import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { distributorAccountNameNeedles, distributorAccountNameRegex, excludeDistributorAccountSql, matchSalesToShipTo, normalizeAccountName } from "@/lib/sources/sales-to-registry";

describe("matchSalesToShipTo", () => {
  it("normalizes punctuation", () => {
    assert.equal(normalizeAccountName("  Gold Coast — Distribution  "), "gold coast distribution");
  });

  it("matches national distributors", () => {
    const kehe = matchSalesToShipTo("KEHE Distributors", null);
    assert.equal(kehe?.orderingMethod, "KEHE");
  });

  it("prefers shipping company over customer", () => {
    const hit = matchSalesToShipTo("Random Retailer", "Craft Collective Homegrown");
    assert.equal(hit?.orderingMethod, "DSD");
    assert.equal(hit?.partnerSlug, "craft-collective");
  });
});

describe("distributor account filter", () => {
  const hidden = (name: string) => new RegExp(distributorAccountNameRegex(), "i").test(name);

  it("never hides a store because its name contains the letters lad", () => {
    for (const name of [
      "Sprouts Farmers Market #850 – Philadelphia, PA",
      "Sprouts Farmers Market #604 – Holladay, UT",
      "Altered States Wellness Glade Parks",
      "Aladdin Cafe",
      "Herb Lady",
    ]) {
      assert.equal(hidden(name), false, name);
    }
  });

  it("matches LAD by its HubSpot company id and other distributors as before", () => {
    const sql = excludeDistributorAccountSql("a");
    assert.match(sql, /a\.external_id IN \('52706785428'\)/);
    assert.match(sql, /a\.source = 'hubspot'/);
    assert.equal(hidden("KeHE Distributors, LLC"), true);
    assert.equal(hidden("Gold Coast Distribution"), true);
  });

  it("checks the same names as plain text pieces, which need no escaping", () => {
    const sql = excludeDistributorAccountSql("a");
    for (const needle of distributorAccountNameNeedles()) {
      assert.match(needle, /^[a-z0-9]+( [a-z0-9]+)*$/, needle);
      assert.ok(sql.includes(`'%${needle}%'`), needle);
    }
    assert.match(sql, /regexp_replace\(lower\(btrim\(a\.name\)\), '\\s\+', ' ', 'g'\) LIKE ANY/);
  });
});
