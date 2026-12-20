import assert from "node:assert/strict";
import test from "node:test";
import { buildKeheFill, hasZeroStreak, sumFill, type KeheStoreWeek } from "@/lib/sources/kehe-fill-model";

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
  const weeks = ["2026-01-04", "2026-01-11", "2026-01-18", "2026-01-25"];
  const rows: KeheStoreWeek[] = [
    week("s1", "Earth Fare Asheville", weeks[0]!, 287.28, 63.84, "p1", "Earth Fare"),
    week("s1", "Earth Fare Asheville", weeks[1]!, 100, 0, "p1", "Earth Fare"),
    week("s1", "Earth Fare Asheville", weeks[2]!, 100, 0, "p1", "Earth Fare"),
    week("s2", "Earth Fare Other", weeks[2]!, 50, 50, "p1", "Earth Fare"),
    week("p1", "Earth Fare", weeks[2]!, 999, 999, null, null),
    week("tiny", "Tiny Store", weeks[3]!, 40, 0, null, null),
    week("low", "Low Store", weeks[3]!, 200, 10, null, null),
  ];
  for (let index = 0; index < 10; index += 1) {
    const day = `2025-10-${String(index + 1).padStart(2, "0")}`;
    rows.push(week("old", "Old Store", day, 10, 10, null, null));
  }

  const report = buildKeheFill(rows, { from: "2026-01-01", to: "2026-12-31" }, "2026-12-07", "s1");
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
  assert.equal(hasZeroStreak([{ reportWeek: "2026-01-04", ordered: 10, shipped: 0 }, { reportWeek: "2026-01-18", ordered: 10, shipped: 0 }]), false);
});

test("territory labels replace rep names and states sort by fill rate", () => {
  const rows: KeheStoreWeek[] = [
    { ...week("ca", "California Store", "2026-02-01", 100, 90, null, null), ownerName: "James Boyce", state: "California" },
    { ...week("fl", "Florida Store", "2026-02-01", 100, 40, null, null), ownerName: "Zak Burke", state: "Florida" },
    { ...week("tx", "Texas Store", "2026-02-01", 100, 70, null, null), ownerName: "Weston Porter", state: "Texas" },
  ];
  const report = buildKeheFill(rows, { from: "2026-01-01", to: "2026-12-31" }, "2026-12-07", null);
  assert.deepEqual(
    report.owners.map((row) => row.label).sort(),
    ["All other states", "California", "Southeast"],
  );
  assert.deepEqual(
    report.states.map((row) => row.label),
    ["Florida", "Texas", "California"],
  );

  const split = buildKeheFill(
    [
      { ...week("tx1", "Texas Name", "2026-02-01", 100, 80, null, null), state: "Texas" },
      { ...week("tx2", "Texas Code", "2026-02-01", 100, 20, null, null), state: "TX" },
    ],
    { from: "2026-01-01", to: "2026-12-31" },
    "2026-12-07",
    null,
  );
  assert.equal(split.states.length, 1);
  assert.equal(split.states[0]?.label, "Texas");
  assert.equal(split.states[0]?.ordered, 200);
  assert.equal(split.states[0]?.fill, 0.5);
});

function week(
  accountId: string,
  name: string,
  reportWeek: string,
  ordered: number,
  shipped: number,
  parentAccountId: string | null,
  parentName: string | null,
): KeheStoreWeek {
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
    reportWeek,
    ordered,
    shipped,
  };
}
