import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterRetailerDoors,
  industryOptions,
  parseRetailerMapFilters,
  retailerMapQuery,
} from "@/lib/retailer-map-filters";
import { toDoor } from "@/lib/retailer-map";

const door = (customerType: "key" | "new" | null, industryType: string | null, region = "TX") => ({ customerType, industryType, region });

describe("Retailer Map filters", () => {
  it("defaults to all customer types and all industries", () => {
    assert.deepEqual(parseRetailerMapFilters({}), { customerType: "all", industry: "all", ordered: "all", region: "all" });
    assert.equal(retailerMapQuery(parseRetailerMapFilters({})), "");
  });

  it("round-trips through the URL and ignores unknown values", () => {
    const filters = parseRetailerMapFilters(new URLSearchParams("type=at-risk&industry=Kava+Bars&ordered=90&region=CA"));
    assert.deepEqual(filters, { customerType: "at-risk", industry: "Kava Bars", ordered: "90", region: "CA" });
    assert.deepEqual(parseRetailerMapFilters(new URLSearchParams(retailerMapQuery(filters).slice(1))), filters);
    assert.equal(parseRetailerMapFilters({ type: "vip", ordered: "7" }).customerType, "all");
    assert.equal(parseRetailerMapFilters({ type: "vip", ordered: "7" }).ordered, "all");
  });

  it("filters by customer type and industry, with a blank industry as Needs a type", () => {
    const doors = [door("key", "Kava Bars"), door("new", null), door("key", null, "CA")];
    assert.equal(filterRetailerDoors(doors, { customerType: "key", industry: "all", region: "all" }).length, 2);
    assert.equal(filterRetailerDoors(doors, { customerType: "all", industry: "Needs a type", region: "all" }).length, 2);
    assert.equal(filterRetailerDoors(doors, { customerType: "key", industry: "Needs a type", region: "CA" }).length, 1);
    assert.deepEqual(industryOptions(doors), ["Kava Bars", "Needs a type"]);
  });
});

describe("Retailer Map door", () => {
  it("is a HubSpot location with its coordinates, status, industry and 12-month revenue", () => {
    const shaped = toDoor(
      {
        id: "1409f898-c465-4dc9-a3da-bb4595e79376",
        name: "Kava Works",
        address: "1 Main St, Colorado Springs, CO 80903",
        state: "CO",
        industry: "Kava Bars",
        status: "key",
        last_order: "2026-12-01",
        period_revenue: "1200.5",
        lat: "38.8",
        lng: "-104.8",
      },
      new Map([["1409f898-c465-4dc9-a3da-bb4595e79376", { periodLabel: "Last 12 months", revenue: 1, skus: [{ sku: "A", revenue: 1 }] }]]),
    );
    assert.equal(shaped.href, "/locations/1409f898-c465-4dc9-a3da-bb4595e79376");
    assert.equal(shaped.customerType, "key");
    assert.equal(shaped.lat, 38.8);
    assert.equal(shaped.lastShip, "2026-12-01");
    assert.equal(shaped.commerce?.revenue, 1200.5);
    assert.deepEqual(shaped.commerce?.skus, [{ sku: "A", revenue: 1 }]);
  });

  it("has no pin without coordinates", () => {
    const shaped = toDoor({ id: "x", name: "No pin", status: null, period_revenue: 0 }, new Map());
    assert.ok(Number.isNaN(shaped.lat));
    assert.equal(shaped.commerce, null);
    assert.equal(shaped.customerType, null);
  });
});
