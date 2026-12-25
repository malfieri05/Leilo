import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planHold, type HoldPlan, type SavedFlag, type SavedOrder } from "@/lib/sources/old-order-duplicates";
import type { OrderDraft } from "@/lib/sources/types";

const line = { sku: "Moscow Mule – Single Can", productType: "Can", quantity: 96, revenue: 265.92 };
const draft = (change: Partial<OrderDraft> = {}) =>
  ({
    externalId: "1061", hubspotOrderName: "#FL-1061", accountExternalId: "kava-daddy", revenue: 265.92,
    shipDate: "2022-07-27", oldDirect: true, lines: [line], ...change,
  }) as OrderDraft;
const first = draft({ externalId: "1056", hubspotOrderName: "#FL-1056" });
const bOrder = draft({ externalId: "b", hubspotOrderName: "#B-1064", oldDirect: false });

const saved = (id: string, change: Partial<SavedOrder> = {}): SavedOrder => ({
  externalId: id, name: `#FL-${id}`, companyId: "kava-daddy", revenue: 265.92, savedRevenue: 265.92, shipDate: "2022-07-27", ...change,
});
const flag = (choice: SavedFlag["choice"]): SavedFlag => ({ externalId: "1061", matchExternalId: "1056", choice });
const plan = (input: Partial<Parameters<typeof planHold>[0]>) => planHold({ drafts: [], savedOld: [], savedB: [], flags: [], ...input });
const total = (result: HoldPlan) => Math.round(result.orders.reduce((sum, order) => sum + Number(order.revenue), 0) * 100) / 100;

describe("holding possible duplicate old orders", () => {
  it("saves both Kava Daddy orders and counts one until someone chooses", () => {
    const result = plan({ drafts: [first, draft()] });
    assert.deepEqual(result.orders.map((order) => order.externalId), ["1056", "1061"], "nothing is dropped");
    assert.equal(total(result), 265.92);
    assert.deepEqual(result.orders[1].lines, [], "its units are not counted either");
    assert.deepEqual(result.flags, [{ externalId: "1061", matchExternalId: "1056", revenue: 265.92, lines: [line] }]);
  });

  it("saves an old order that matches a #B- order, flagged with it", () => {
    const result = plan({ drafts: [draft(), bOrder] });
    assert.equal(result.orders.length, 2);
    assert.equal(total(result), 265.92);
    assert.equal(result.flags[0].matchExternalId, "b");
  });

  it("Keep counts the order and Exclude leaves it out, also when the sync reads it again", () => {
    const again = (choice: SavedFlag["choice"]) =>
      plan({ drafts: [first, draft()], savedOld: [saved("1056"), saved("1061", { savedRevenue: 0 })], flags: [flag(choice)] });
    assert.equal(total(again(null)), 265.92);
    assert.equal(total(again("exclude")), 265.92);
    assert.equal(total(again("keep")), 531.84);
    assert.deepEqual(again("keep").orders[1].lines, [line]);
    for (const choice of [null, "keep", "exclude"] as const) assert.deepEqual(again(choice).clear, []);
  });

  it("does not lose a choice when the two orders stop matching", () => {
    const moved = { drafts: [draft({ revenue: 100 })], savedOld: [saved("1056"), saved("1061", { savedRevenue: 0 })] };
    assert.equal(total(plan({ ...moved, flags: [flag("exclude")] })), 0);
    assert.equal(total(plan({ ...moved, flags: [flag("keep")] })), 100);
    const open = plan({ ...moved, flags: [flag(null)] });
    assert.equal(total(open), 100);
    assert.deepEqual(open.clear, ["1061"], "nobody chose, so the flag goes");
  });

  it("flags an order saved earlier when its #B- match arrives later", () => {
    const result = plan({ drafts: [bOrder], savedOld: [saved("1061")] });
    assert.deepEqual(result.zero, ["1061"]);
    assert.deepEqual(result.flags, [{ externalId: "1061", matchExternalId: "b", revenue: 265.92, lines: null }]);
    const undone = plan({ drafts: [{ ...bOrder, revenue: 0 }], savedOld: [saved("1061", { savedRevenue: 0 })], flags: [{ ...flag(null), matchExternalId: "b" }] });
    assert.deepEqual([undone.restore, undone.clear], [["1061"], ["1061"]]);
  });

  it("puts right an order that a cut-off sync or a choice made mid-sync left wrong", () => {
    const savedOld = [saved("1056"), saved("1061")];
    const other = draft({ externalId: "k", hubspotOrderName: "#K-9", oldDirect: false });
    assert.deepEqual(plan({ drafts: [other], savedOld, flags: [flag("exclude")] }).zero, ["1061"]);
    const zeroed = [saved("1056"), saved("1061", { savedRevenue: 0 })];
    assert.deepEqual(plan({ drafts: [], savedOld: zeroed, flags: [flag("keep")] }).restore, ["1061"]);
  });

  it("leaves everything else alone, and does not add an unpaid old order", () => {
    const other = draft({ externalId: "k", hubspotOrderName: "#K-9", oldDirect: false });
    const result = plan({ drafts: [other, draft({ revenue: 0 })] });
    assert.deepEqual(result, { flags: [], orders: [other], zero: [], restore: [], clear: [] });
    const cancelled = plan({ drafts: [draft({ revenue: 0 })], savedOld: [saved("1061")] });
    assert.equal(cancelled.orders.length, 1, "a saved order still updates to $0");
  });
});
