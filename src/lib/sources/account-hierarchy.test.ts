import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  accountRollupKey,
  accountRollupKeySql,
  accountRootJoinSql,
  accountRootsCte,
  chainNameLinkSql,
  linkParentAccountId,
  parentExternalLinkSql,
  rollupLeaders,
  type RollupLocation,
} from "@/lib/sources/account-hierarchy";
import { HUBSPOT_COMPANY_HIERARCHY_PROPERTIES, hubspotCompanyHierarchy } from "@/lib/sources/hubspot-company-hierarchy";
import { propertiesAfterSearch400 } from "@/lib/sources/hubspot-api";

const requested = new Set<string>(HUBSPOT_COMPANY_HIERARCHY_PROPERTIES);

describe("hubspot company hierarchy", () => {
  it("maps parent, zip, and the KEHE chain name", () => {
    const fields = hubspotCompanyHierarchy(
      "store-1",
      {
        hs_parent_company_id: "sprouts",
        zip: "80202",
        kehe_internal_company_name: "Sprouts Farmers Market",
        unfi_internal_company_name: "Sprouts UNFI",
      },
      requested,
    );
    assert.deepEqual(fields, {
      parentExternalId: "sprouts",
      postalCode: "80202",
      chainName: "Sprouts Farmers Market",
    });
  });

  it("drops a self parent and a blank zip", () => {
    const fields = hubspotCompanyHierarchy(
      "sprouts",
      { hs_parent_company_id: "sprouts", zip: "  ", unfi_internal_company_name: "Sprouts Farmers Market" },
      requested,
    );
    assert.equal(fields.parentExternalId, null);
    assert.equal(fields.postalCode, null);
    assert.equal(fields.chainName, "Sprouts Farmers Market");
  });

  it("omits a property HubSpot rejected so a later sync can keep the stored value", () => {
    const next = propertiesAfterSearch400(
      ["name", ...HUBSPOT_COMPANY_HIERARCHY_PROPERTIES],
      {
        message: "Property values were not valid",
        errors: [{ code: "PROPERTY_DOESNT_EXIST", context: { propertyName: ["hs_parent_company_id"] } }],
      },
      HUBSPOT_COMPANY_HIERARCHY_PROPERTIES,
    );
    assert.ok(next);
    assert.equal(next.includes("hs_parent_company_id"), false);
    assert.equal(next.includes("zip"), true);
    const fields = hubspotCompanyHierarchy("store-1", { hs_parent_company_id: "sprouts", zip: "80202" }, new Set(next));
    assert.equal("parentExternalId" in fields, false);
    assert.equal(fields.postalCode, "80202");
  });
});

describe("parent resolve", () => {
  const peers = [
    { id: "parent-uuid", externalId: "sprouts", name: "Sprouts Farmers Market" },
    { id: "other-uuid", externalId: "other", name: "Other Chain" },
  ];

  it("links a child to the parent company id", () => {
    assert.equal(
      linkParentAccountId(
        { id: "door-uuid", externalId: "door", parentExternalId: "sprouts", chainName: null },
        peers,
      ),
      "parent-uuid",
    );
  });

  it("ignores a company that lists itself as parent", () => {
    assert.equal(
      linkParentAccountId(
        { id: "parent-uuid", externalId: "sprouts", parentExternalId: "sprouts", chainName: null },
        peers,
      ),
      null,
    );
  });

  it("uses an exact chain name when no parent id is set", () => {
    assert.equal(
      linkParentAccountId(
        { id: "door-uuid", externalId: "door", parentExternalId: null, chainName: "sprouts farmers market" },
        peers,
      ),
      "parent-uuid",
    );
  });

  it("leaves the parent blank when the chain name matches nothing or more than one company", () => {
    assert.equal(
      linkParentAccountId(
        { id: "door-uuid", externalId: "door", parentExternalId: null, chainName: "Missing Chain" },
        peers,
      ),
      null,
    );
    const twins = [
      { id: "a", externalId: "a", name: "Twin" },
      { id: "b", externalId: "b", name: "Twin" },
    ];
    assert.equal(
      linkParentAccountId({ id: "door", externalId: "door", parentExternalId: null, chainName: "Twin" }, twins),
      null,
    );
  });

  it("does not fall back to a chain name when the parent id is set but missing", () => {
    assert.equal(
      linkParentAccountId(
        {
          id: "door-uuid",
          externalId: "door",
          parentExternalId: "not-synced-yet",
          chainName: "Sprouts Farmers Market",
        },
        peers,
      ),
      null,
    );
  });

  it("keeps the parent link SQL to one hop and an exact name", () => {
    assert.match(parentExternalLinkSql, /child\.id <> parent\.id/);
    assert.match(chainNameLinkSql, /lower\(btrim\(parent\.name\)\) = lower\(btrim\(child\.chain_name\)\)/);
    assert.match(chainNameLinkSql, /picked\.matches = 1/);
    assert.doesNotMatch(chainNameLinkSql, /LIKE/i);
    assert.match(accountRollupKeySql("a"), /COALESCE\(\(\(SELECT roots FROM account_roots\) ->> a\.id::text\)::uuid, a\.id\)/);
    assert.match(accountRootsCte(), /^account_roots AS MATERIALIZED[\s\S]*WITH RECURSIVE chain/);
    assert.match(accountRootJoinSql("a"), /^LEFT JOIN accounts parent ON parent\.id = COALESCE\(.*account_roots/);
    assert.match(accountRollupKeySql("a"), /a\.chain_name/);
  });
});

describe("account and location rollup", () => {
  const rows: RollupLocation[] = [
    {
      id: "scottsdale",
      name: "Sprouts #39 Scottsdale",
      parentAccountId: "sprouts",
      parentName: "Sprouts Farmers Market",
      chainName: "Sprouts Farmers Market",
      industryType: "Natural Chain Grocery",
      parentIndustryType: "Natural Chain Grocery",
      revenue: 100,
      skus: ["CAN-A", "CAN-B"],
      city: "Scottsdale",
      state: "AZ",
      postalCode: "85251",
    },
    {
      id: "denver",
      name: "Sprouts #12 Denver",
      parentAccountId: "sprouts",
      parentName: "Sprouts Farmers Market",
      chainName: "Sprouts Farmers Market",
      industryType: "Natural Chain Grocery",
      parentIndustryType: "Natural Chain Grocery",
      revenue: 50,
      skus: ["CAN-B", "CAN-C"],
      city: "Denver",
      state: "CO",
      postalCode: "80202",
    },
    {
      id: "liquor",
      name: "5K Liquor",
      parentAccountId: null,
      parentName: null,
      chainName: null,
      industryType: "Liquor Store",
      parentIndustryType: null,
      revenue: 40,
      skus: ["CAN-A"],
      city: "Denver",
      state: "CO",
      postalCode: "80205",
    },
  ];

  it("rolls two Sprouts doors into one account and keeps an independent in both lists", () => {
    const locations = rollupLeaders(rows, "location");
    const accounts = rollupLeaders(rows, "account");
    assert.equal(locations.length, 3);
    assert.deepEqual(
      accounts.map((row) => ({ name: row.name, revenue: row.revenue, locations: row.locationCount, skus: row.skuCount })),
      [
        { name: "Sprouts Farmers Market", revenue: 150, locations: 2, skus: 3 },
        { name: "5K Liquor", revenue: 40, locations: 1, skus: 1 },
      ],
    );
    const liquorLocation = locations.find((row) => row.name === "5K Liquor");
    const liquorAccount = accounts.find((row) => row.name === "5K Liquor");
    assert.equal(liquorLocation?.revenue, liquorAccount?.revenue);
    assert.equal(liquorLocation?.locationCount, 1);
    assert.equal(accountRollupKey(rows[0]), "id:sprouts");
    assert.equal(accountRollupKey(rows[2]), "id:liquor");
  });

  it("groups doors by chain name when the parent company is not linked", () => {
    const doors = rows.slice(0, 2).map((row) => ({ ...row, parentAccountId: null, parentName: null }));
    const accounts = rollupLeaders(doors, "account");
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0]?.name, "Sprouts Farmers Market");
    assert.equal(accounts[0]?.locationCount, 2);
    assert.equal(accounts[0]?.revenue, 150);
  });
});
