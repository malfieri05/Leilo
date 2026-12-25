import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { gunzipSync } from "node:zlib";
import { buildRetention, quarterSpan, sameDayIn, type Kept, type PaidRow } from "@/lib/goals/retention";

/**
 * The orders behind docs/audits/retention-baseline.md: numbered stores, revenue by month, no names. Every span here
 * is whole months, so the month totals give the audit's exact counts.
 */
const fixture = JSON.parse(gunzipSync(readFileSync(join(process.cwd(), "src/lib/goals/retention-fixture.json.gz"))).toString("utf8")) as {
  channels: string[];
  chains: Record<string, number[]>;
  rows: [number, number, number, number, number][];
};
const rows = fixture.rows.map(([loc, root, month, channel, revenue]): PaidRow => {
  const at = String(month);
  return { loc: `${loc}`, root: `${root}`, day: `${at.slice(0, 4)}-${at.slice(4)}-15`, revenue, channel: fixture.channels[channel], self: root >= 0 };
});
const chains = Object.fromEntries(Object.entries(fixture.chains).map(([root, stores]) => [root, stores.map(String)]));
const report = buildRetention(rows, chains, 2027, "2026-12-24");

const counts = (kept: Kept) => [kept.kept, kept.base];
const percent = (value: number | null) => Math.round(value! * 1000) / 10;

describe("retention matches the baseline audit", () => {
  it("has the annual rates", () => {
    assert.deepEqual(counts(report.last.all.customers), [1382, 1863]);
    assert.equal(percent(report.last.all.revenue.rate), 83.7);
    assert.ok(Math.abs(report.last.all.revenue.base - 2_857_711) < 2_857_711 * 0.0005);
    assert.deepEqual(counts(report.last.Direct.customers), [508, 822]);
    assert.deepEqual(counts(report.last.KEHE.customers), [643, 680]);
    assert.deepEqual(counts(report.last.DSD.customers), [232, 395]);
    assert.deepEqual((["Direct", "KEHE", "DSD"] as const).map((channel) => percent(report.last[channel].revenue.rate)), [73, 102.4, 78.2]);
  });

  it("has the 2024 to 2025 rate", () => {
    const earlier = buildRetention(rows, chains, 2026, "2026-12-24");
    assert.deepEqual(counts(earlier.last.all.customers), [752, 1120]);
    assert.deepEqual(earlier.current!.all, report.last.all);
  });

  it("has the four 2026 quarters and their average", () => {
    assert.deepEqual(report.quarters.map((quarter) => percent(quarter.customers.rate)), [62.2, 58.7, 54.5, 46.9]);
    assert.deepEqual(report.quarters.map((quarter) => percent(quarter.revenue.rate)), [82, 94.4, 95.2, 78.9]);
    assert.equal(percent(report.quarterAverage.customers), 55.6);
    assert.equal(percent(report.quarterAverage.revenue), 87.6);
  });

  it("has the month by month pace", () => {
    assert.deepEqual(report.pace.last.map(percent), [42.2, 52, 62.2, 66.6, 68.9, 70.6, 71.7, 72.5, 72.9, 73.5, 73.6, 74.2]);
    assert.ok(report.pace.current.every((value) => value == null));
  });

  it("goes back to 2022 for Direct", () => {
    assert.deepEqual(report.direct.map((item) => [item.from, percent(item.pair.customers.rate)]), [[2022, 78], [2023, 59.1], [2024, 52.8], [2025, 61.8]]);
  });

  it("has nothing for 2027 until it starts", () => {
    assert.equal(report.current, null);
    assert.equal(report.samePoint, null);
  });
});

describe("retention rules", () => {
  const row = (loc: string, day: string, revenue: number, extra: Partial<PaidRow> = {}): PaidRow => ({ loc, root: loc, day, revenue, channel: "Direct", self: false, ...extra });

  it("keeps a store that switched channels, but not in its old channel's row", () => {
    const result = buildRetention([row("a", "2026-02-01", 100), row("a", "2027-02-01", 50, { channel: "KEHE" })], {}, 2027, "2027-06-30");
    assert.deepEqual(counts(result.current!.all.customers), [1, 1]);
    assert.deepEqual(counts(result.current!.Direct.customers), [0, 1]);
  });

  it("counts every store of a self-distribution chain when one orders", () => {
    const chain = { self: true, root: "hq" };
    const result = buildRetention([row("s1", "2026-02-01", 100, chain), row("s2", "2027-02-01", 80, chain)], { hq: ["s1", "s2", "s3"] }, 2027, "2027-06-30");
    assert.deepEqual(counts(result.current!.all.customers), [3, 3]);
    assert.equal(result.current!.all.revenue.rate, 0.8);
  });

  it("does not count a return as an order, but takes it off revenue", () => {
    const result = buildRetention([row("a", "2026-02-01", 100), row("a", "2026-03-01", -40), row("a", "2027-02-01", -10)], {}, 2027, "2027-06-30");
    assert.deepEqual(counts(result.current!.all.customers), [0, 1]);
    assert.equal(result.current!.all.revenue.base, 60);
  });

  it("compares a running year with the same date a year ago", () => {
    const data = [row("a", "2025-05-01", 10), row("b", "2025-05-01", 10), row("a", "2026-03-01", 10), row("b", "2026-11-01", 10), row("b", "2027-04-02", 10)];
    const result = buildRetention(data, {}, 2027, "2027-04-15");
    assert.deepEqual(counts(result.last.all.customers), [2, 2]);
    assert.deepEqual(counts(result.samePoint!.all.customers), [1, 2]);
    assert.deepEqual(result.quarters.at(-1)!.partial, true);
    assert.ok(result.quarterSamePoint[2]);
  });

  it("handles leap days and quarter ends", () => {
    assert.equal(sameDayIn(2027, "2028-02-29"), "2027-02-28");
    assert.equal(sameDayIn(2024, "2028-02-29"), "2024-02-29");
    assert.deepEqual(quarterSpan(2027, 4), { from: "2027-10-01", to: "2027-12-31" });
    assert.deepEqual(quarterSpan(2027, 1, "2027-02-10"), { from: "2027-01-01", to: "2027-02-10" });
  });
});

describe("late KEHE and DSD reports", () => {
  const sale = (loc: string, day: string, channel: string, partner = "") => ({ loc, root: loc, day, revenue: 10, channel, partner, self: false });
  const report = (rows: PaidRow[]) => buildRetention(rows, {}, 2027, "2027-01-31").samePoint!.all.customers;
  const base = ["a", "b", "c"].map((loc) => sale(loc, "2025-06-01", "Direct"));
  it("counts last year's stores only through the date each distributor has reported to", () => {
    const rows = [...base, sale("a", "2026-01-10", "DSD", "x"), sale("b", "2026-01-25", "DSD", "x"), sale("c", "2026-01-30", "Direct"), sale("z", "2027-01-12", "DSD", "x")];
    assert.equal(report(rows).kept, 2);
  });
  it("counts none of a distributor's January when it has reported nothing this year yet", () => {
    const rows = [...base, sale("a", "2026-01-10", "DSD", "x"), sale("b", "2026-12-20", "DSD", "x"), sale("z", "2027-01-20", "DSD", "y")];
    assert.equal(report(rows).kept, 0);
  });
  it("counts orders of a distributor that stopped reporting long ago", () => {
    const rows = [...base, sale("a", "2026-01-10", "DSD", "x"), sale("b", "2026-05-01", "DSD", "x")];
    assert.equal(buildRetention(rows, {}, 2027, "2027-06-30").samePoint!.all.customers.kept, 2);
    // Right after it passes the lag, and in the middle of a quarter.
    assert.equal(report([...base, sale("a", "2026-01-10", "DSD", "x")]).kept, 1);
    const stopped = [...base, sale("a", "2026-01-10", "DSD", "x"), sale("b", "2026-04-10", "DSD", "x"), sale("c", "2027-05-01", "Direct")];
    assert.equal(buildRetention(stopped, {}, 2027, "2027-05-20").quarterSamePoint[2].customers.kept, 1);
  });
  it("keeps comparing a finished quarter with what has been reported until the reports are in", () => {
    const rows = [...base, sale("a", "2026-01-10", "KEHE"), sale("b", "2026-02-10", "KEHE"), sale("c", "2026-03-25", "KEHE"), sale("a", "2027-01-10", "KEHE"), sale("b", "2027-03-10", "KEHE")];
    const q1 = (day: string, more: PaidRow[] = []) => buildRetention([...rows, ...more], {}, 2027, day).quarterSamePoint[1].customers.kept;
    assert.equal(q1("2027-03-30"), 2);
    assert.equal(q1("2027-04-02"), 2);
    assert.equal(q1("2027-04-20", [sale("c", "2027-04-05", "KEHE")]), 3);
  });
});
