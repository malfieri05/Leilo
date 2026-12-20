import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  directoryQueryString,
  isUuid,
  parseDirectoryFilters,
  parseDirectoryLevel,
  parseDirectoryScope,
  parseDistributorFilters,
} from "@/lib/directory/params";
import { buysThroughFromKeys, changePct, penetrationPct, statusFromKey } from "@/lib/directory/rows";
import { distributorKind, distributorStatusFromType } from "@/lib/directory/distributors";

describe("directory params", () => {
  it("defaults to the accounts level and the revenue sort", () => {
    assert.equal(parseDirectoryLevel({}), "accounts");
    assert.equal(parseDirectoryLevel({ level: "locations" }), "locations");
    const filters = parseDirectoryFilters({}, "accounts");
    assert.equal(filters.sort, "revenue");
    assert.equal(filters.dir, "desc");
    assert.equal(filters.page, 1);
    assert.equal(filters.pageSize, 50);
  });

  it("drops unknown sorts, statuses, and page sizes", () => {
    const filters = parseDirectoryFilters(
      { sort: "drop table", status: "key,bogus,at-risk", size: "7", page: "-3", lastOrder: "45" },
      "locations",
    );
    assert.equal(filters.sort, "revenue");
    assert.deepEqual(filters.status, ["key", "at-risk"]);
    assert.equal(filters.pageSize, 50);
    assert.equal(filters.page, 1);
    assert.equal(filters.lastOrderWithin, "");
  });

  it("only allows the structure filter on accounts", () => {
    assert.equal(parseDirectoryFilters({ structure: "multi" }, "accounts").structure, "multi");
    assert.equal(parseDirectoryFilters({ structure: "multi" }, "locations").structure, "");
  });

  it("only accepts a UUID as the account filter", () => {
    assert.equal(parseDirectoryFilters({ account: "nope" }, "locations").accountId, null);
    const id = "123e4567-e89b-12d3-a456-426614174000";
    assert.equal(parseDirectoryFilters({ account: id }, "locations").accountId, id);
    assert.equal(isUuid(id), true);
    assert.equal(isUuid("123"), false);
  });

  it("defaults the distributor toggle to Active", () => {
    assert.deepEqual(parseDistributorFilters({}).status, ["active"]);
    assert.deepEqual(parseDistributorFilters({ status: "past" }).status, ["past"]);
    assert.deepEqual(parseDistributorFilters({ status: "nope" }).status, ["active"]);
    assert.deepEqual(parseDistributorFilters({ status: "all" }).status, ["active", "past", "prospect"]);
  });

  it("uses the same Region and Period parsing as the sales pages", () => {
    const { scope } = parseDirectoryScope({ region: "southeast", range: "ytd" }, new Date("2026-06-15T12:00:00Z"));
    assert.equal(scope.region, "southeast");
    assert.ok(scope.asOf <= scope.today);
  });

  it("leaves defaults out of the shareable query string", () => {
    const { query } = parseDirectoryScope({});
    assert.equal(directoryQueryString(query, "accounts", null), "");
    assert.equal(directoryQueryString(query, "locations", null), "?level=locations");
  });
});

describe("directory rows", () => {
  it("turns SQL buy-through keys into channels and DSD partners", () => {
    assert.deepEqual(buysThroughFromKeys(["dsd", "dsd:lad", "kehe", "direct"]), {
      channels: ["Direct", "KEHE", "DSD"],
      dsdPartners: ["lad"],
    });
    assert.deepEqual(buysThroughFromKeys(null), { channels: [], dsdPartners: [] });
  });

  it("maps only known status keys", () => {
    assert.equal(statusFromKey("at-risk"), "at-risk");
    assert.equal(statusFromKey("other"), null);
  });

  it("has no change or penetration without a base", () => {
    assert.equal(changePct(10, 0), null);
    assert.equal(changePct(150, 100), 50);
    assert.equal(penetrationPct(1, 0), null);
    assert.equal(penetrationPct(5, 4), 100);
  });
});

describe("distributors", () => {
  it("reads status from the HubSpot Type", () => {
    assert.equal(distributorStatusFromType("Active Distributor"), "active");
    assert.equal(distributorStatusFromType("past distributor"), "past");
    assert.equal(distributorStatusFromType("Prospect Distributor"), "prospect");
    assert.equal(distributorStatusFromType("Key Customer"), null);
  });

  it("tells KEHE and UNFI apart from DSD partners", () => {
    assert.equal(distributorKind("KeHE Distributors, LLC", null), "kehe");
    assert.equal(distributorKind("UNFI", null), "unfi");
    assert.equal(distributorKind("Alabev", "Regional Distributor"), "dsd");
    assert.equal(distributorKind("Some Co", "Grocery"), "other");
  });
});
