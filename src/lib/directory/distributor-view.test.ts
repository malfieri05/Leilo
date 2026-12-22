import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fullMapHref, salesLabel, salesMonths, servedListHref } from "@/lib/directory/distributor-view";

describe("distributor page shaping", () => {
  it("stops the months at the as-of date", () => {
    const monthly = { year: 2026, salesTo: [10, 20, 30, 0], salesThrough: [1, 2, 3, 0] };
    const months = salesMonths(monthly, "2026-03-14");
    assert.deepEqual(months.map((month) => month.label), ["Jan", "Feb", "Mar"]);
    assert.deepEqual(months[2], { label: "Mar", tooltipLabel: "Mar 2026, to date", salesTo: 30, salesThrough: 3 });
    assert.equal(salesMonths(monthly, "2026-12-31").length, 12);
  });

  it("names the period", () => {
    assert.equal(salesLabel({ range: "ytd" }, "through"), "YTD sales through");
    assert.equal(salesLabel({ range: "mtd" }, "to"), "MTD sales to");
    assert.equal(salesLabel({ range: "custom" }, "to"), "Sales to (period)");
  });

  it("links to the accounts list with the same region and period", () => {
    const href = servedListHref({ region: "california", range: "mtd", activity: "note" }, ["dsd:gusto"], "locations");
    const url = new URL(href, "http://x");
    assert.equal(url.pathname, "/accounts");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      region: "california",
      range: "mtd",
      through: "dsd:gusto",
      level: "locations",
    });
    assert.equal(servedListHref({}, ["kehe"], "accounts"), "/accounts?through=kehe");
  });

  it("only sends active DSD partners to the DSD map", () => {
    assert.equal(fullMapHref({ kind: "dsd", status: "active" }), "/dsd-map");
    assert.equal(fullMapHref({ kind: "dsd", status: "past" }), "/retailer-map");
    assert.equal(fullMapHref({ kind: "kehe", status: "active" }), "/retailer-map");
  });
});
