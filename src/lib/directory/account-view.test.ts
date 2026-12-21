import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DSD_PARTNER_CONFIG } from "@/config/dsd-partners";
import {
  channelDistributor,
  channelTag,
  locationRecords,
  locationStatusCounts,
  monthlyPoints,
  podCount,
  skuList,
  skuRecords,
  sortLocationRecords,
  type DistributorCompany,
} from "@/lib/directory/account-view";
import { ordersLabel } from "@/lib/directory/columns";
import type { AccountLocationRow, MonthlyRevenue, SkuRow } from "@/lib/directory/types";

const gusto = DSD_PARTNER_CONFIG.find((entry) => entry.slug === "gusto")!;

function location(over: Partial<AccountLocationRow>): AccountLocationRow {
  return {
    id: "a",
    name: "Store A",
    status: null,
    state: "CA",
    lastOrder: null,
    periodOrders: 0,
    periodRevenue: 0,
    skusCarried: 0,
    mixPods: 0,
    extractPods: 0,
    flakesPods: 0,
    cansUnreported: false,
    canPodsOf: 6,
    mixPodsOf: 3,
    hasOrdered: true,
    hubspotId: "1",
    ...over,
  } as AccountLocationRow;
}

function sku(over: Partial<SkuRow>): SkuRow {
  return { sku: "S1", name: "One", kind: "other", group: "Kava Powders", periodRevenue: 0, lastOrdered: "2026-01-01", locations: 1, carried: true, carriedLocations: 1, ...over };
}

describe("account page monthly chart", () => {
  const monthly: MonthlyRevenue = {
    currentYear: 2026,
    priorYear: 2025,
    current: [10, 20, 35, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    prior: [1, 2, 30, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    toDate: { current: 33, prior: 12 },
  };

  it("stops at the month in progress and compares it on the same day", () => {
    const points = monthlyPoints(monthly, "2026-03-15");
    assert.deepEqual(points.map((point) => point.label), ["Jan", "Feb", "Mar"]);
    assert.deepEqual(points.map((point) => point.value), [10, 20, 33]);
    assert.deepEqual(points.map((point) => point.priorYearValue), [1, 2, 12]);
  });

  it("covers all 12 months in December", () => {
    assert.equal(monthlyPoints(monthly, "2026-12-20").length, 12);
  });
});

describe("distributor behind a channel", () => {
  const company = (over: Partial<DistributorCompany>): DistributorCompany => ({
    id: "id-1",
    name: "Some Co",
    hubspotId: "9",
    status: "active",
    ...over,
  });

  it("has none for direct orders", () => {
    assert.equal(channelDistributor("Direct", "", []), null);
  });

  it("matches DSD partners by company ID and never by name", () => {
    const sameName = company({ id: "wrong", name: gusto.label, hubspotId: "123" });
    const right = company({ id: "right", name: "Any name", hubspotId: gusto.companyId });
    assert.deepEqual(channelDistributor("DSD", "gusto", [sameName, right]), {
      label: "Any name",
      href: "/distributors/right",
    });
    assert.deepEqual(channelDistributor("DSD", "gusto", [sameName]), { label: gusto.label, href: null });
  });

  it("does not guess when a DSD order names no known partner", () => {
    assert.deepEqual(channelDistributor("DSD", "", []), { label: "Partner not named on the order", href: null });
    assert.deepEqual(channelDistributor("DSD", "old-slug", []), { label: "old-slug", href: null });
  });

  it("links KEHE and UNFI to one company, or to the list when there are several", () => {
    const kehe = company({ id: "k", name: "KEHE Distributors, LLC" });
    const unfi = [company({ id: "u1", name: "UNFI East" }), company({ id: "u2", name: "UNFI West" })];
    assert.equal(channelDistributor("KEHE", "", [kehe, ...unfi])?.href, "/distributors/k");
    assert.equal(channelDistributor("UNFI", "", [kehe, ...unfi])?.href, "/distributors?kind=unfi");
    assert.equal(channelDistributor("KEHE", "", [{ ...kehe, status: "past" }])?.href, "/distributors?kind=kehe");
  });

  it("names the partner in the header tag", () => {
    assert.equal(channelTag({ channel: "KEHE", partner: "" }), "KEHE");
    assert.equal(channelTag({ channel: "DSD", partner: "gusto" }), "DSD: Gusto");
    assert.equal(channelTag({ channel: "DSD", partner: "" }), "DSD");
  });
});

describe("account page lists", () => {
  it("counts locations that never ordered apart from those with no status", () => {
    const counts = locationStatusCounts([
      location({ status: "key" }),
      location({ status: null }),
      location({ status: null, hasOrdered: false }),
      location({ status: "past", hasOrdered: false }),
    ]);
    assert.deepEqual([counts.key, counts.none, counts.never, counts.past], [1, 1, 1, 1]);
  });

  it("groups flavors, formats and other products, carried first, and suggests only upsell items", () => {
    const flavor = (name: string, group = "Can flavors") => ({ sku: `flavor:${name}`, name, kind: "flavor" as const, group });
    const rows = skuList(
      [
        sku({ ...flavor("Pina Colada") }),
        sku({ ...flavor("Berry", "Kava powder flavors") }),
        sku({ ...flavor("Raspberry Hibiscus"), carried: false, carriedLocations: 0, lastOrdered: "2025-01-01" }),
        sku({ sku: "other:Kava Flakes", name: "Kava Flakes", group: "Kava Flakes", carried: false, carriedLocations: 0 }),
        sku({ sku: "other:Drink Mix Berry – Single Stick", name: "Drink Mix Berry – Single Stick" }),
        sku({ sku: "format:Single cans", name: "Single cans", kind: "format", group: "Formats" }),
      ],
      [
        flavor("Raspberry Hibiscus"),
        flavor("Pina Colada"),
        flavor("Berry", "Kava powder flavors"),
        flavor("Orange", "Kava powder flavors"),
        { sku: "format:4-packs", name: "4-packs", kind: "format", group: "Formats", note: "KEHE: Pina Colada" },
      ],
    );
    assert.deepEqual(rows.map((row) => [row.name, row.state]), [
      ["Pina Colada", "carried"],
      ["Raspberry Hibiscus", "not-carried"],
      ["Berry", "carried"],
      ["Orange", "not-carried"],
      ["Single cans", "carried"],
      ["4-packs", "not-carried"],
      ["Drink Mix Berry – Single Stick", "carried"],
    ]);
    assert.equal(rows[1].lastOrdered, "2025-01-01");
    assert.deepEqual(podCount(rows, "can"), { carried: 1, of: 2 });
    assert.deepEqual(podCount(rows, "mix"), { carried: 1, of: 2 });
    assert.deepEqual(skuRecords(rows).map((row) => row.name), ["Pina Colada", "Berry", "Single cans", "Drink Mix Berry – Single Stick"]);
  });

  it("sorts blanks last in both directions", () => {
    const rows = locationRecords([
      location({ id: "1", name: "B", lastOrder: null }),
      location({ id: "2", name: "A", lastOrder: "2026-01-02", status: "past" }),
      location({ id: "3", name: "C", lastOrder: "2026-03-02", status: "key" }),
    ]);
    const ids = (key: "lastOrderDate" | "status", dir: "asc" | "desc") =>
      sortLocationRecords(rows, key, dir).map((row) => row.id);
    assert.deepEqual(ids("lastOrderDate", "desc"), ["3", "2", "1"]);
    assert.deepEqual(ids("lastOrderDate", "asc"), ["2", "3", "1"]);
    assert.deepEqual(ids("status", "asc"), ["3", "2", "1"]);
  });

  it("names the order count for the period", () => {
    assert.equal(ordersLabel({ range: "ytd" }), "Orders YTD");
    assert.equal(ordersLabel({ range: "all" }), "Orders (all time)");
  });
});
