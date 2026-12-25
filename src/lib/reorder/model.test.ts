import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isOverdue,
  median,
  overdueForAccount,
  overdueIds,
  parseReorderFilters,
  reorderScore,
  reorderView,
  type ReorderRow,
} from "@/lib/reorder/model";

const row = (id: string, patch: Partial<ReorderRow> = {}): ReorderRow => ({
  id,
  name: `Store ${id}`,
  state: "CA",
  accountId: `account-${id}`,
  accountName: `Account ${id}`,
  hasParent: true,
  channel: "Direct",
  partner: null,
  owner: "Rep One",
  industry: "Grocery",
  orders: 5,
  gapDays: 10,
  daysSince: 30,
  times: 3,
  lastOrder: "2026-11-21",
  lastAmount: 90,
  averageOrder: 100,
  revenueAtRisk: 100,
  runRateTooEarly: false,
  ...patch,
});

describe("typical gap", () => {
  it("is the middle value, or the average of the middle two", () => {
    assert.equal(median([30, 7, 14]), 14);
    assert.equal(median([7, 14, 21, 28]), 17.5);
    assert.equal(median([]), null);
  });

  it("counts days since the last order against the median gap", () => {
    // Gaps of 10, 20 and 60 days: median 20. 31 days since Mar 31 is 1.55x.
    const score = reorderScore(["2026-01-01", "2026-01-11", "2026-01-31", "2026-04-01"], "2026-05-02");
    assert.deepEqual(score, { gapDays: 20, daysSince: 31, times: 1.55 });
    assert.equal(isOverdue(score!), true);
  });

  it("needs orders on 3 different days, and counts one day once", () => {
    assert.equal(reorderScore(["2026-01-01", "2026-01-11"], "2026-05-02"), null);
    assert.equal(reorderScore(["2026-01-01", "2026-01-01", "2026-01-11"], "2026-05-02"), null);
    assert.equal(reorderScore(["2026-01-11", "2026-01-01", "2026-01-21", "2026-01-21"], "2026-01-31")?.gapDays, 10);
  });

  it("is overdue above 1.5 times the gap, not at it", () => {
    assert.equal(isOverdue({ gapDays: 20, daysSince: 30 }), false);
    assert.equal(isOverdue({ gapDays: 20, daysSince: 31 }), true);
  });

  it("does not go negative for an order dated today or later", () => {
    assert.equal(reorderScore(["2026-01-01", "2026-01-11", "2026-01-21"], "2026-01-20")?.daysSince, 0);
  });
});

describe("Reorder Radar view", () => {
  const rows = [
    row("1", { times: 3, averageOrder: 100, revenueAtRisk: 100 }),
    row("2", { channel: "KEHE", times: 5, daysSince: 200, gapDays: 40, averageOrder: 50, revenueAtRisk: 50, owner: null, state: "FL" }),
    row("3", { channel: "DSD", partner: "lad", times: 2, averageOrder: 25, revenueAtRisk: 25, accountId: "account-1" }),
    row("4", { daysSince: 5 }),
  ];
  const view = (input: Record<string, string>) => reorderView({ rows }, parseReorderFilters(input));

  it("lists only overdue locations, most overdue first", () => {
    assert.deepEqual(view({ age: "all" }).rows.map((item) => item.id), ["2", "1", "3"]);
    assert.deepEqual(view({ age: "all" }).total, { locations: 3, atRisk: 175 });
  });

  it("sorts by revenue at risk, with locations that have none last", () => {
    const blank = [...rows, row("5", { revenueAtRisk: null })];
    const sorted = reorderView({ rows: blank }, parseReorderFilters({ age: "all", sort: "atRisk" })).rows;
    assert.deepEqual(sorted.map((item) => item.id), ["1", "2", "3", "5"]);
  });

  it("shows a too-early rate on its row but leaves it out of Revenue at risk", () => {
    const early = [...rows, row("6", { revenueAtRisk: 400, runRateTooEarly: true })];
    const all = reorderView({ rows: early }, parseReorderFilters({ age: "all" }));
    assert.equal(all.rows.find((item) => item.id === "6")?.revenueAtRisk, 400);
    assert.deepEqual(all.total, { locations: 4, atRisk: 175 });
  });

  it("leaves out past customers unless asked, and always counts both", () => {
    assert.deepEqual(view({}).rows.map((item) => item.id), ["1", "3"]);
    assert.deepEqual(view({}).total, { locations: 2, atRisk: 125 });
    for (const age of ["", "recent", "past", "all"]) assert.deepEqual(view({ age }).counts, { current: 2, past: 1 });
    assert.deepEqual(view({ channel: "kehe" }).counts, { current: 0, past: 1 });
  });

  it("splits the total by channel, and keeps every channel when one is picked", () => {
    const all = view({ age: "all" });
    assert.equal(all.byChannel.reduce((sum, item) => sum + item.summary.locations, 0), all.total.locations);
    assert.equal(all.byChannel.reduce((sum, item) => sum + item.summary.atRisk, 0), all.total.atRisk);
    const kehe = view({ channel: "kehe", age: "all" });
    assert.equal(kehe.total.locations, 1);
    assert.deepEqual(kehe.byChannel, all.byChannel);
  });

  it("filters by region, state, owner, partner, search and time since the last order", () => {
    assert.deepEqual(view({ region: "southeast", age: "all" }).rows.map((item) => item.id), ["2"]);
    assert.deepEqual(view({ state: "ca" }).rows.map((item) => item.id), ["1", "3"]);
    assert.deepEqual(view({ owner: "Unassigned", age: "all" }).rows.map((item) => item.id), ["2"]);
    assert.deepEqual(view({ partner: "lad" }).rows.map((item) => item.id), ["3"]);
    assert.deepEqual(view({ q: "STORE 1" }).rows.map((item) => item.id), ["1"]);
    assert.deepEqual(view({ age: "past" }).rows.map((item) => item.id), ["2"]);
    assert.deepEqual(view({ age: "recent" }).rows.map((item) => item.id), ["1", "3"]);
  });

  it("gives the lists and badges the same overdue locations", () => {
    assert.deepEqual(overdueForAccount({ rows }, "account-1").map((item) => item.id), ["1", "3"]);
    const ids = overdueIds({ rows });
    assert.deepEqual(ids.locations, ["1", "2", "3"]);
    assert.deepEqual(ids.accounts, ["account-1", "account-2"]);
  });
});
