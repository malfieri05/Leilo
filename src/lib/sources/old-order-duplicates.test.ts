import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Sql } from "@/lib/db";
import {
  planHold,
  saveOldOrderChoice,
  settleOldOrderChoices,
  waitingOldDuplicatesNote,
  type HoldPlan,
  type SavedFlag,
  type SavedOrder,
} from "@/lib/sources/old-order-duplicates";
import type { OrderDraft } from "@/lib/sources/types";

const line = { sku: "Moscow Mule – Single Can", productType: "Can", quantity: 96, revenue: 265.92 };
const draft = (change: Partial<OrderDraft> = {}) =>
  ({
    externalId: "1061", hubspotOrderName: "#FL-1061", accountExternalId: "kava-daddy", revenue: 265.92,
    shipDate: "2022-07-27", oldDirect: true, lines: [line], ...change,
  }) as OrderDraft;
/** The #B- order that 1061 matches. */
const first = draft({ externalId: "1056", hubspotOrderName: "#B-1056", oldDirect: false });
const bOrder = draft({ externalId: "b", hubspotOrderName: "#B-1064", oldDirect: false });

const saved = (id: string, change: Partial<SavedOrder> = {}): SavedOrder => ({
  externalId: id, name: `#FL-${id}`, companyId: "kava-daddy", revenue: 265.92, savedRevenue: 265.92, shipDate: "2022-07-27", ...change,
});
const flag = (choice: SavedFlag["choice"]): SavedFlag => ({ externalId: "1061", matchExternalId: "1056", choice });
const plan = (input: Partial<Parameters<typeof planHold>[0]>) => planHold({ drafts: [], savedOld: [], savedB: [], flags: [], ...input });
const total = (result: HoldPlan) => Math.round(result.orders.reduce((sum, order) => sum + Number(order.revenue), 0) * 100) / 100;

describe("holding possible duplicate old orders", () => {
  it("saves both orders and counts one until someone chooses", () => {
    const result = plan({ drafts: [first, draft()] });
    assert.deepEqual(result.orders.map((order) => order.externalId), ["1056", "1061"], "nothing is dropped");
    assert.equal(total(result), 265.92);
    assert.deepEqual(result.orders[1].lines, [], "its units are not counted either");
    assert.deepEqual(result.flags, [{ externalId: "1061", matchExternalId: "1056", revenue: 265.92, lines: [line] }]);
  });

  it("counts both Kava Daddy orders: two old orders never flag each other", () => {
    const pair = [draft({ externalId: "1056", hubspotOrderName: "#FL-1056" }), draft()];
    const result = plan({ drafts: pair });
    assert.equal(total(result), 531.84);
    assert.deepEqual(result, { flags: [], orders: pair, zero: [], restore: [], clear: [] });
    const flaggedBefore = plan({ savedOld: [saved("1056"), saved("1061", { savedRevenue: 0 })], flags: [flag(null)] });
    assert.deepEqual([flaggedBefore.restore, flaggedBefore.clear], [["1061"], ["1061"]], "one flagged by the old rule gets its amount back");
  });

  it("saves an old order that matches a #B- order, flagged with it", () => {
    const result = plan({ drafts: [draft(), bOrder] });
    assert.equal(result.orders.length, 2);
    assert.equal(total(result), 265.92);
    assert.equal(result.flags[0].matchExternalId, "b");
  });

  it("Keep counts the order and Exclude leaves it out, also when the sync reads it again", () => {
    const again = (choice: SavedFlag["choice"]) =>
      plan({ drafts: [first, draft()], savedOld: [saved("1061", { savedRevenue: 0 })], savedB: [saved("1056")], flags: [flag(choice)] });
    assert.equal(total(again(null)), 265.92);
    assert.equal(total(again("exclude")), 265.92);
    assert.equal(total(again("keep")), 531.84);
    assert.deepEqual(again("keep").orders[1].lines, [line]);
    for (const choice of [null, "keep", "exclude"] as const) assert.deepEqual(again(choice).clear, []);
  });

  it("does not lose a choice when the two orders stop matching", () => {
    const moved = { drafts: [draft({ revenue: 100 })], savedOld: [saved("1061", { savedRevenue: 0 })], savedB: [saved("1056")] };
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
    const savedOld = [saved("1061")];
    const savedB = [saved("1056")];
    const other = draft({ externalId: "k", hubspotOrderName: "#K-9", oldDirect: false });
    assert.deepEqual(plan({ drafts: [other], savedOld, savedB, flags: [flag("exclude")] }).zero, ["1061"]);
    const zeroed = [saved("1061", { savedRevenue: 0 })];
    assert.deepEqual(plan({ drafts: [], savedOld: zeroed, savedB, flags: [flag("keep")] }).restore, ["1061"]);
  });

  it("leaves everything else alone, and does not add an unpaid old order", () => {
    const other = draft({ externalId: "k", hubspotOrderName: "#K-9", oldDirect: false });
    const result = plan({ drafts: [other, draft({ revenue: 0 })] });
    assert.deepEqual(result, { flags: [], orders: [other], zero: [], restore: [], clear: [] });
    const cancelled = plan({ drafts: [draft({ revenue: 0 })], savedOld: [saved("1061")] });
    assert.equal(cancelled.orders.length, 1, "a saved order still updates to $0");
  });
});

describe("Keep and Exclude in the database", () => {
  /** Records every statement; `flagged` false answers like a flag a sync already cleared. */
  function fakeSql(flagged: boolean, rows: Record<string, unknown>[] = []) {
    const ran: string[] = [];
    const sql = {
      query: (text: string) => {
        ran.push(text.replace(/\s+/g, " "));
        return Promise.resolve(rows);
      },
      transaction: (steps: unknown[]) => Promise.resolve(steps.map(() => (flagged ? [{ external_id: "1061" }] : []))),
    };
    return { sql: sql as unknown as Sql, ran };
  }
  const changesOrders = (text: string) => /^(UPDATE orders|DELETE FROM order_lines|INSERT INTO order_lines)/.test(text);

  it("touches an order only through its flag, so a click on an outdated row changes nothing", async () => {
    for (const choice of ["keep", "exclude"] as const) {
      const { sql, ran } = fakeSql(false);
      assert.equal(await saveOldOrderChoice(sql, "org", { externalId: "1061", choice, by: "a@b.c" }), false);
      const changes = ran.filter(changesOrders);
      assert.equal(changes.length, choice === "keep" ? 3 : 2);
      for (const text of changes) assert.match(text, /old_order_duplicates d/, text);
    }
  });

  it("puts a choice made during a save back after it", async () => {
    const keep = fakeSql(true, [{ external_id: "1061", choice: "keep" }]);
    await settleOldOrderChoices(keep.sql, "org", [draft()]);
    assert.ok(keep.ran.some((text) => text.startsWith("INSERT INTO order_lines")));
    const held = fakeSql(true, [{ external_id: "1061", choice: null }]);
    await settleOldOrderChoices(held.sql, "org", [draft()]);
    assert.ok(held.ran.some((text) => text.startsWith("UPDATE orders o SET revenue = 0")));
    const none = fakeSql(true);
    await settleOldOrderChoices(none.sql, "org", [bOrder]);
    assert.deepEqual(none.ran, []);
  });

  it("asks for a second look when an excluded order's match stops counting", async () => {
    const row = { external_id: "1061", order_number: "#FL-1061", match_number: "#B-1056", amount: 265.92, choice: "exclude" };
    const note = (match_amount: number | null) => waitingOldDuplicatesNote(fakeSql(true, [{ ...row, match_amount }]).sql, "org");
    assert.equal(await note(265.92), "");
    assert.match(await note(0), /check again.*#FL-1061 \(#B-1056\)/);
    assert.match(await note(null), /check again/);
  });

  it("does not let a kept order use up the #B- order a later one matches", () => {
    const later = saved("1062", { shipDate: "2022-07-28" });
    const b = { externalId: "b", name: "#B-1", companyId: "kava-daddy", revenue: 265.92, shipDate: "2022-07-28" };
    const result = plan({ savedOld: [saved("1061"), later], savedB: [b], flags: [{ externalId: "1061", matchExternalId: "b", choice: "keep" }] });
    assert.deepEqual(result.zero, ["1062"]);
    assert.equal(result.flags[0].matchExternalId, "b");
  });
});
