import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { oldDirectKind, oldDirectNote, planOldDirect, type SavedBOrder } from "@/lib/sources/hubspot-old-direct";
import { classifyHubSpotOverviewOrder } from "@/lib/sources/hubspot-sales-segment";
import { applySliceResult, laneFromLegacy, searchFiltersForState } from "@/lib/sources/hubspot-sync-cursor";
import type { OrderDraft } from "@/lib/sources/types";

const STORE = "florida-leilo.myshopify.com";
const fl = {
  hs_order_name: "#FL-1002",
  hs_total_price: "569.08",
  hs_source_store: STORE,
  hs_external_created_date: "2022-04-28T23:09:22Z",
  hs_tags: "Florida,  ParcelDelivery",
};
const airgoods = {
  hs_order_name: "A930774",
  hs_total_price: "861.12",
  hs_source_store: STORE,
  hs_external_created_date: "2023-08-16T20:45:26Z",
  hs_tags: "airgoods,  ParcelDelivery,  stack",
};

describe("old Direct orders", () => {
  it("finds the #FL- orders of 2022 and the Airgoods-numbered orders of 2023", () => {
    assert.equal(oldDirectKind(fl), "fl");
    assert.equal(oldDirectKind({ ...fl, hs_order_name: "#FL-1062", hs_external_created_date: "2022-07-27T20:16:10Z" }), "fl");
    assert.equal(oldDirectKind(airgoods), "airgoods");
    assert.equal(oldDirectKind({ ...airgoods, hs_order_name: "S406267", hs_external_created_date: "2023-08-02T19:43:37Z" }), "airgoods");
    assert.equal(oldDirectKind({ ...airgoods, hs_external_created_date: String(Date.parse("2023-12-11T16:10:37Z")) }), "airgoods");
  });

  it("leaves everything else out", () => {
    const no = (change: Record<string, string | null>, base: Record<string, string> = fl) =>
      assert.equal(oldDirectKind({ ...base, ...change }), null, JSON.stringify(change));
    // Rep Rally names that begin with FL, a new-style name, extra text, no number sign
    for (const hs_order_name of ["#FLYZHBDCRGFG3Y", "#B-1063", "#FL-10021", "#FL-1002-R", "FL-1002", "", null]) no({ hs_order_name });
    no({ hs_external_created_date: "2022-08-01T00:00:00Z" });
    no({ hs_external_created_date: "2026-05-01T00:00:00Z" });
    no({ hs_external_created_date: null });
    no({ hs_source_store: "another-store.myshopify.com" });
    no({ hs_source_store: null });

    for (const hs_order_name of ["#B-4015", "#A930774", "A93077", "A9307741", "B930774", "Mable#1"]) no({ hs_order_name }, airgoods);
    no({ hs_tags: "ParcelDelivery,  stack" }, airgoods);
    no({ hs_tags: "not-airgoods" }, airgoods);
    no({ hs_tags: null }, airgoods);
    no({ hs_external_created_date: "2023-07-31T23:59:59Z" }, airgoods);
    no({ hs_external_created_date: "2024-01-01T00:00:00Z" }, airgoods);
  });

  it("classifies them the way a #B- order is classified, and still ignores the name alone", () => {
    const base = { orderName: "A930774", sourceStore: STORE, tags: airgoods.hs_tags };
    const store = { companyName: "WildEye Wellness", companyIndustryType: "Non-Alcoholic Bottle Shop" };
    assert.equal(classifyHubSpotOverviewOrder({ ...base, ...store }).segment, "ignore");
    for (const company of [
      store,
      { companyName: "KEHE Distributors, LLC", companyIndustryType: "Mainline Distributor" },
      { companyName: "Some Distributor", companyIndustryType: "Independent Distributor" },
      { companyName: null, companyIndustryType: null },
    ]) {
      assert.deepEqual(
        classifyHubSpotOverviewOrder({ ...base, ...company, oldDirect: true }),
        classifyHubSpotOverviewOrder({ ...base, ...company, orderName: "#B-1" }),
      );
    }
    assert.equal(classifyHubSpotOverviewOrder({ ...base, ...store, oldDirect: true }).orderingMethod, "Direct");
  });
});

describe("old Direct double-count guard", () => {
  const order = (change: Partial<OrderDraft> = {}) =>
    ({ externalId: "1", accountExternalId: "77", revenue: 215.28, shipDate: "2023-09-06", lines: [], ...change }) as unknown as OrderDraft;
  const b = (change: Partial<SavedBOrder> = {}): SavedBOrder => ({
    name: "#B-3300", companyId: "77", revenue: 215.28, shipDate: "2023-09-06", ...change,
  });
  const none = new Set<string>();
  const left = (orders: OrderDraft[], saved: SavedBOrder[]) => planOldDirect(orders, saved, none).leftOut.length;

  it("leaves out an order already saved as #B-", () => {
    const plan = planOldDirect([order({ hubspotOrderName: "A631199" })], [b()], none);
    assert.equal(plan.save.length, 0);
    assert.match(oldDirectNote(plan.leftOut, plan.check), /Left out old Direct orders already saved as #B-: A631199 \(#B-3300\)/);
    assert.equal(left([order()], [b({ revenue: 215, shipDate: "2023-09-09" })]), 1);
  });

  it("keeps an order when the company, amount or date differs", () => {
    assert.equal(left([order()], [b({ companyId: "78" })]), 0);
    assert.equal(left([order()], [b({ revenue: 217 })]), 0);
    assert.equal(left([order()], [b({ shipDate: "2023-09-10" })]), 0);
    assert.equal(left([order({ accountExternalId: null })], [b()]), 0);
    assert.equal(oldDirectNote([], []), "");
  });

  it("does not add an unpaid order", () => {
    for (const revenue of [0, null, -5]) assert.equal(planOldDirect([order({ revenue })], [], none).save.length, 0);
  });

  it("always updates an order that is already saved, and reports a later match", () => {
    const saved = new Set(["1"]);
    const zero = planOldDirect([order({ revenue: 0 })], [b()], saved);
    assert.deepEqual([zero.save.length, zero.added.length, zero.check.length], [1, 0, 0]);
    const later = planOldDirect([order({ hubspotOrderName: "A631199" })], [b()], saved);
    assert.deepEqual([later.save.length, later.leftOut.length, later.check.length], [1, 0, 1]);
    assert.match(oldDirectNote(later.leftOut, later.check), /Possible double count.*A631199 \(#B-3300\)/);
  });

  it("lets one #B- order stand for one old order only", () => {
    assert.equal(left([order(), order({ externalId: "2" })], [b()]), 1);
    assert.equal(left([order(), order({ externalId: "2" })], [b(), b({ name: "#B-3301" })]), 2);
  });
});

describe("old Direct sync lane", () => {
  it("reads everything once, even when the old cursor was already past its first full read", () => {
    const old = { mode: "incremental", stream: "companies", lastObjectId: "0", watermark: "2026-12-21T19:47:41.109Z" };
    const first = laneFromLegacy("old_direct", old);
    assert.equal(first.mode, "backfill");
    assert.equal(first.stream, "orders_fl");
    assert.deepEqual(searchFiltersForState(first).map((filter) => filter.value), ["#FL-"]);
    const second = applySliceResult(first, { exhausted: true, lastObjectId: "9" }).state;
    assert.equal(second.stream, "orders_airgoods");
    assert.deepEqual(searchFiltersForState(second)[0], { propertyName: "hs_tags", operator: "CONTAINS_TOKEN", value: "airgoods" });
    const done = applySliceResult(second, { exhausted: true, lastObjectId: "9" });
    assert.equal(done.continueSync, false);
    assert.equal(done.state.mode, "incremental");
    assert.ok(searchFiltersForState(done.state).some((filter) => filter.propertyName === "hs_lastmodifieddate"));
  });
});
