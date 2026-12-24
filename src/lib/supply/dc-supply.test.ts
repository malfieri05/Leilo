import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDcSupply, dcBars } from "@/lib/supply/dc-supply";
import { history } from "@/lib/supply/dc-supply-fixture";

describe("DC weeks of supply", () => {
  const report = buildDcSupply(history());
  const row = (dc: string, upc: string) => report.rows.find((r) => r.dcCode === dc && r.upc === upc)!;

  it("estimates weekly movement and ARK weeks from the history", () => {
    const pina = row("19", "850031385009");
    assert.equal(pina.weekly, 98);
    assert.equal(pina.onHand, 28);
    assert.ok(Math.abs((pina.arkWeeksOnHand as number) - 28 / 98) < 1e-9);
    assert.ok(Math.abs((pina.arkWeeksOnPo as number) - 600 / 98) < 1e-9);
    assert.equal(pina.keheWeeksOnHand, 5);
    assert.equal(pina.confidence, "Medium");
    assert.equal(pina.level, "red");
    assert.deepEqual(pina.flags, ["kehe-off"]);
  });

  it("ignores KEHE's weeks on a data error row", () => {
    const berry = row("19", "850031385689");
    assert.deepEqual(berry.flags, ["data-error"]);
    assert.equal(berry.keheWeeksOnHand, null);
    assert.equal(berry.difference, null);
    assert.equal(berry.arkWeeksOnHand, "no-movement");
  });

  it("labels No movement with a streak reaching the start of history", () => {
    const romeo = row("18", "850031385009");
    assert.deepEqual(romeo.flags, ["no-movement"]);
    assert.deepEqual(romeo.streak, { since: "2026-12-03", days: 12, atLeast: true });
    assert.equal(romeo.streakText, "No movement");
  });

  it("builds DC bars with KEHE's subtotal as the marker for all SKUs and the row's weeks for one SKU", () => {
    const all = dcBars(report, null);
    const dallas = all.find((bar) => bar.dcCode === "19")!;
    assert.equal(dallas.onHand, 278);
    assert.equal(dallas.weekly, 98);
    assert.equal(dallas.keheTotalWeeks, 17);
    // The 250 Relax Berry units never move, so they do not pad the bar: Piña Colada alone sets it (28 / 98 = 0.29 wk).
    assert.ok(Math.abs((dallas.arkWeeksOnHand as number) - 28 / 98) < 1e-9);
    assert.equal(dallas.level, "red");
    const berry = dcBars(report, "850031385689").find((bar) => bar.dcCode === "19")!;
    assert.equal(berry.keheTotalWeeks, null);
    assert.equal(berry.arkWeeksOnHand, "no-movement");
    const pina = dcBars(report, "850031385009").find((bar) => bar.dcCode === "19")!;
    assert.equal(pina.keheTotalWeeks, 9);
  });

  it("leaves rows with no estimate out of the DC bar", () => {
    const base = report.rows.find((r) => r.dcCode === "19" && r.upc === "850031385009")!;
    const fresh = { ...base, upc: "999", sku: "New SKU", onHand: 900, onPo: 0, weekly: null };
    const bar = dcBars({ rows: [base, fresh], dcTotals: [] }, null)[0]!;
    assert.ok(Math.abs((bar.arkWeeksOnHand as number) - 28 / 98) < 1e-9);
    assert.equal(bar.onHand, 928);
  });
});
