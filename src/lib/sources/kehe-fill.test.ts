import assert from "node:assert/strict";
import test from "node:test";
import type { Sql } from "@/lib/db";
import { loadKeheFill } from "@/lib/sources/kehe-fill";
import {
  buildKeheFill,
  sumFill,
  type KeheFillTotals,
  type KeheStoreTotals,
  type KeheWeekTotals,
} from "@/lib/sources/kehe-fill-model";

test("fill rate sums dollars before dividing and keeps a zero ship week", () => {
  const totals = sumFill([
    { ordered: 100, shipped: 0 },
    { ordered: 100, shipped: 100 },
  ]);
  assert.equal(totals.ordered, 200);
  assert.equal(totals.shipped, 100);
  assert.equal(totals.fill, 0.5);
  assert.equal(sumFill([]).fill, null);
  assert.equal(sumFill([{ ordered: 0, shipped: 0 }]).fill, null);
});

test("Earth Fare Asheville week of 2025-08-02", () => {
  const totals = sumFill([{ ordered: 287.28, shipped: 63.84 }]);
  assert.equal(totals.ordered, 287.28);
  assert.equal(totals.shipped, 63.84);
  assert.equal(totals.fill && Math.round(totals.fill * 1000) / 10, 22.2);
});

test("headlines, streaks, the $100 floor, and chain rollup", () => {
  const weeks: KeheWeekTotals[] = [
    ...Array.from({ length: 10 }, (_, index) => ({
      week: `2025-10-${String(index + 1).padStart(2, "0")}`,
      ordered: 10,
      shipped: 10,
    })),
    { week: "2026-01-04", ordered: 287.28, shipped: 63.84 },
    { week: "2026-01-11", ordered: 100, shipped: 0 },
    { week: "2026-01-18", ordered: 1149, shipped: 1049 },
    { week: "2026-01-25", ordered: 240, shipped: 10 },
  ];
  const stores = [
    { ...store("s1", "Earth Fare Asheville", 487.28, 63.84, "p1", "Earth Fare"), zeroWeeks: 2, zeroStreak: true },
    store("s2", "Earth Fare Other", 50, 50, "p1", "Earth Fare"),
    store("p1", "Earth Fare", 999, 999, null, null),
    { ...store("tiny", "Tiny Store", 40, 0, null, null), zeroWeeks: 1 },
    store("low", "Low Store", 200, 10, null, null),
  ];
  const picked = { accountId: "s1", name: "Earth Fare Asheville", externalId: "s1", weeks: weeks.slice(10, 13) };

  const report = buildKeheFill({ weeks, stores, store: picked }, { from: "2026-01-01", to: "2026-12-31" }, "2026-12-07");
  assert.equal(report.latestWeek, "2026-01-25");
  assert.equal(report.weeks.length, 4);
  assert.equal(report.headlines.weeks13.from, "2025-10-02");
  assert.equal(report.headlines.ytd.ordered, 287.28 + 100 + 1149 + 240);
  assert.equal(report.chains.find((row) => row.label === "Earth Fare")?.zeroWeeks, 2);
  assert.equal(report.headlines.allTime.ordered, 287.28 + 100 + 100 + 50 + 999 + 40 + 200 + 100);
  assert.equal(report.headlines.latest.ordered, 40 + 200);
  assert.equal(report.headlines.latest.fill, 10 / 240);
  assert.equal(report.chains.find((row) => row.label === "Earth Fare")?.ordered, 287.28 + 100 + 100 + 50);
  assert.equal(report.chains.some((row) => row.ordered === 999), false);
  assert.equal(report.lowest.some((row) => row.accountId === "tiny"), false);
  assert.equal(report.lowest[0]?.accountId, "low");
  assert.equal(report.streaks.some((row) => row.accountId === "s1"), true);
  assert.equal(report.streaks.some((row) => row.accountId === "tiny"), false);
  assert.equal(report.store?.weeks.length, 3);
  assert.equal(report.store?.weeks[0]?.shipped, 63.84);
});

test("the database totals weeks and stores, with the zero-week streak rule", async () => {
  const calls: { text: string; params: unknown[] }[] = [];
  const sql = { query: async (text: string, params: unknown[]) => (calls.push({ text, params }), [{}]) } as unknown as Sql;
  const report = await loadKeheFill(sql, "org", "california", { from: "2026-01-01", to: null } as never, "2026-12-07", null);
  assert.equal(calls.length, 1);
  assert.match(calls[0]!.text, /shipped <= 0\.0001/);
  assert.match(calls[0]!.text, /BOOL_OR\(gap <= 8\)/);
  assert.match(calls[0]!.text, /GROUP BY o\.account_id, o\.report_week/);
  assert.equal(calls[0]!.params.includes("CA"), true);
  assert.equal(report.latestWeek, null);
  assert.equal(report.period.fill, null);
  assert.equal(report.store, null);
});

test("territory labels replace rep names and states sort by fill rate", () => {
  const report = buildKeheFill(
    totals([
      { ...store("ca", "California Store", 100, 90, null, null), ownerName: "James Boyce", state: "California" },
      { ...store("fl", "Florida Store", 100, 40, null, null), ownerName: "Zak Burke", state: "Florida" },
      { ...store("tx", "Texas Store", 100, 70, null, null), ownerName: "Weston Porter", state: "Texas" },
    ]),
    { from: "2026-01-01", to: "2026-12-31" },
    "2026-12-07",
  );
  assert.deepEqual(
    report.owners.map((row) => row.label).sort(),
    ["All other states", "California", "Southeast"],
  );
  assert.deepEqual(
    report.states.map((row) => row.label),
    ["Florida", "Texas", "California"],
  );

  const split = buildKeheFill(
    totals([
      { ...store("tx1", "Texas Name", 100, 80, null, null), state: "Texas" },
      { ...store("tx2", "Texas Code", 100, 20, null, null), state: "TX" },
    ]),
    { from: "2026-01-01", to: "2026-12-31" },
    "2026-12-07",
  );
  assert.equal(split.states.length, 1);
  assert.equal(split.states[0]?.label, "Texas");
  assert.equal(split.states[0]?.ordered, 200);
  assert.equal(split.states[0]?.fill, 0.5);
});

function totals(stores: KeheStoreTotals[]): KeheFillTotals {
  return { weeks: [], stores, store: null };
}

function store(
  accountId: string,
  name: string,
  ordered: number,
  shipped: number,
  parentAccountId: string | null,
  parentName: string | null,
): KeheStoreTotals {
  return {
    accountId,
    externalId: accountId,
    name,
    industryType: "Natural Chain Grocery",
    ownerName: "Ada",
    state: "NC",
    parentAccountId,
    chainName: null,
    parentName,
    ordered,
    shipped,
    zeroWeeks: 0,
    zeroStreak: false,
  };
}
