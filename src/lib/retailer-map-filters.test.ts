import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isListedOnLocator } from "@/config/store-locator";
import { viewFilterSummary } from "@/lib/export/view-context";
import {
  countByCustomerType,
  CUSTOMER_TYPE_OPTIONS,
  filterRetailerDoors,
  industryOptions,
  parseRetailerMapFilters,
  retailerMapQuery,
} from "@/lib/retailer-map-filters";
import { toDoor } from "@/lib/retailer-map";

const LISTED = ["key", "at-risk", "new", "mature"];
const door = (customerType: "key" | "new" | "past" | null, industryType: string | null, region = "TX") => ({ customerType, industryType, region });

describe("Retailer Map filters", () => {
  it("opens with the types listed on Find Us, Past off, and all industries", () => {
    assert.deepEqual(parseRetailerMapFilters({}), { customerTypes: LISTED, industry: "all", ordered: "all", region: "all" });
    assert.equal(retailerMapQuery(parseRetailerMapFilters({})), "");
  });

  it("round-trips through the URL and ignores unknown values", () => {
    const filters = parseRetailerMapFilters(new URLSearchParams("type=past,at-risk&industry=Kava+Bars&ordered=90&region=CA"));
    assert.deepEqual(filters, { customerTypes: ["at-risk", "past"], industry: "Kava Bars", ordered: "90", region: "CA" });
    assert.deepEqual(parseRetailerMapFilters(new URLSearchParams(retailerMapQuery(filters).slice(1))), filters);
    assert.equal(parseRetailerMapFilters({ type: "vip", ordered: "7" }).customerTypes.length, 4);
    assert.equal(parseRetailerMapFilters({ type: "vip", ordered: "7" }).ordered, "all");
  });

  it("filters by customer type and industry, with a blank industry as Needs a type", () => {
    const doors = [door("key", "Kava Bars"), door("new", null), door("key", null, "CA"), door("past", null), door(null, "Kava Bars")];
    assert.equal(filterRetailerDoors(doors, { customerTypes: ["key"], industry: "all", region: "all" }).length, 2);
    assert.equal(filterRetailerDoors(doors, { customerTypes: ["key", "new"], industry: "Needs a type", region: "all" }).length, 2);
    assert.equal(filterRetailerDoors(doors, { customerTypes: ["key"], industry: "Needs a type", region: "CA" }).length, 1);
    const every = CUSTOMER_TYPE_OPTIONS.map((option) => option.id);
    assert.equal(filterRetailerDoors(doors, { customerTypes: every, industry: "all", region: "all" }).length, 4, "no customer type is never shown");
    assert.equal(filterRetailerDoors(doors, { customerTypes: [], industry: "all", region: "all" }).length, 0);
    assert.deepEqual(countByCustomerType(doors), { key: 2, "at-risk": 0, new: 1, mature: 0, past: 1 });
    assert.deepEqual(industryOptions(doors), ["Kava Bars", "Needs a type"]);
  });
});

describe("Retailer Map customer types", () => {
  it("offers the five types and starts with exactly the ones Find Us lists", () => {
    assert.deepEqual(CUSTOMER_TYPE_OPTIONS.map((option) => option.id), [...LISTED, "past"]);
    assert.deepEqual(CUSTOMER_TYPE_OPTIONS.filter((option) => isListedOnLocator(option.id)).map((option) => option.id), LISTED);
    assert.equal(isListedOnLocator(null), false);
  });

  it("keeps a selection in the URL, also when every type is off, and still opens old one-type links", () => {
    const query = (type: string) => retailerMapQuery(parseRetailerMapFilters({ type }));
    assert.equal(query("mature,new,at-risk,key"), "", "the default is not written");
    assert.equal(query("key,past,at-risk,new,mature"), "?type=key%2Cat-risk%2Cnew%2Cmature%2Cpast");
    assert.equal(query("none"), "?type=none");
    assert.deepEqual(parseRetailerMapFilters({ type: "past" }).customerTypes, ["past"]);
  });

  it("names the selected filters on the export", () => {
    assert.equal(viewFilterSummary("/retailer-map", ""), "Key, At risk, New, Mature");
    assert.equal(viewFilterSummary("/retailer-map", "?type=past&industry=Kava+Bars"), "Past customer · Industry type Kava Bars");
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
