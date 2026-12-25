import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deliveriesOf, expectedArrival, leadTimes, matchDcSku, poSegments, type PoPoint } from "@/lib/supply/kehe-po-match";
import type { KehePo } from "@/lib/supply/kehe-po";

const SHIPPED = "aa99e8d0-c1d5-4071-b915-d240bbb1aed9";
const CANCELLED = "3c85a297-e9ce-400b-b42e-9f16853d69d6";
const UPC = "850031385009";

function po(name: string, poDate: string, units: number, overrides: Partial<KehePo> & { firstUnits?: number } = {}): KehePo {
  const { firstUnits, ...rest } = overrides;
  return {
    objectId: name,
    name,
    poDate,
    stage: SHIPPED,
    canceled: false,
    shippedOn: poDate,
    note: "DC55",
    shipCity: null,
    shipState: null,
    lines: [{ lineName: "Single Can | Pina Colada", masterSku: "Pina Colada – Single Can", upc: UPC, units, firstUnits: firstUnits ?? units, mapping: "upc" }],
    ...rest,
  };
}

function points(...rows: [string, number, number][]): PoPoint[] {
  return rows.map(([date, onHand, onPo]) => ({ stamp: `${date}T10:40:00`, date, onHand, onPo }));
}

function run(pos: KehePo[], series: PoPoint[]) {
  return matchDcSku("55", UPC, series, poSegments(pos));
}

describe("KEHE PO receipts", () => {
  it("matches a PO drop to the open PO and records its lead time (DC55 Pina Colada, Dec 2026)", () => {
    const match = run(
      [po("#B-16351", "2026-11-24", 576), po("#B-16573", "2026-12-15", 576)],
      points(["2026-12-09", 276, 576], ["2026-12-11", 756, 0], ["2026-12-13", 720, 0], ["2026-12-15", 624, 576]),
    );
    assert.equal(match.seed?.matched, 576);
    const [received, , booked] = match.intervals;
    assert.deepEqual(received!.delivered.map((r) => [r.segment.poName, r.units]), [["#B-16351", 576]]);
    assert.equal(received!.explained, true);
    assert.deepEqual(booked!.added.map((s) => s.poName), ["#B-16573"]);
    assert.deepEqual(match.snapshots.map((s) => s.matches), [true, true, true, true]);
    const [delivery] = deliveriesOf([match]);
    assert.equal(delivery!.leadDays, 17);
  });

  it("matches the oldest open PO when a new PO is booked in the same interval (On PO stays flat, on hand jumps)", () => {
    const match = run(
      [po("#B-16424", "2026-12-03", 864), po("#B-16573", "2026-12-15", 864), po("#B-16724", "2026-12-21", 864)],
      points(["2026-12-15", 288, 1728], ["2026-12-17", 108, 1728], ["2026-12-19", 900, 1728]),
    );
    const last = match.intervals[1]!;
    assert.deepEqual(last.added.map((s) => s.poName), ["#B-16724"]);
    assert.deepEqual(last.delivered.map((r) => r.segment.poName), ["#B-16424"]);
    // KEHE booked #B-16724 two days before its HubSpot date: by the PO dates the Dec 19 report does not match.
    assert.equal(match.snapshots[2]!.matches, false);
    assert.equal(match.snapshots[2]!.hubspotOpen, 864);
  });

  it("does not book a PO dated after the report to explain the first report", () => {
    const match = run(
      [po("#B-16245", "2026-11-16", 60), po("#B-16474", "2026-12-07", 60)],
      points(["2026-12-03", 72, 60], ["2026-12-05", 72, 120], ["2026-12-07", 72, 120], ["2026-12-09", 120, 60]),
    );
    assert.deepEqual(match.intervals[0]!.added.map((s) => s.poName), ["#B-16474"]);
    assert.deepEqual(match.intervals[2]!.delivered.map((r) => r.segment.poName), ["#B-16245"]);
  });

  it("counts a drop on a cancelled PO as a cancellation, not a delivery", () => {
    const match = run(
      [po("#B-1", "2026-11-20", 576, { stage: CANCELLED, lines: [{ lineName: "x", masterSku: "x", upc: UPC, units: 0, firstUnits: 576, mapping: "upc" }] })],
      points(["2026-12-03", 300, 576], ["2026-12-05", 250, 0]),
    );
    const [interval] = match.intervals;
    assert.equal(interval!.delivered.length, 0);
    assert.deepEqual(interval!.cancelled.map((r) => [r.segment.poName, r.units]), [["#B-1", 576]]);
    assert.equal(deliveriesOf([match]).length, 0);
  });

  it("counts what a reduced line lost as cancelled and the rest as delivered", () => {
    const reduced = po("#B-2", "2026-11-20", 288, { firstUnits: 576 });
    const match = run([reduced], points(["2026-12-03", 100, 576], ["2026-12-05", 90, 288], ["2026-12-07", 370, 0]));
    assert.deepEqual(match.intervals[0]!.cancelled.map((r) => r.units), [288]);
    assert.deepEqual(match.intervals[1]!.delivered.map((r) => r.units), [288]);
  });

  it("takes a drop smaller than the oldest open PO as a partial receipt", () => {
    const match = run([po("#B-3", "2026-11-10", 864)], points(["2026-12-03", 0, 864], ["2026-12-05", 576, 288], ["2026-12-07", 800, 0]));
    assert.deepEqual(match.intervals[0]!.delivered.map((r) => [r.units, r.partial]), [[576, true]]);
    assert.deepEqual(match.intervals[1]!.delivered.map((r) => [r.units, r.partial]), [[288, false]]);
    assert.equal(match.segments[0]!.status, "done");
  });

  it("shows a drop that matches no PO as unexplained", () => {
    const match = run([po("#B-4", "2026-11-10", 576)], points(["2026-12-03", 100, 576], ["2026-12-05", 90, 176]));
    assert.equal(match.intervals[0]!.explained, false);
    assert.equal(match.intervals[0]!.unexplained, 400);
  });

  it("never delivers a PO Leilo has not shipped", () => {
    const match = run([po("#B-5", "2026-11-10", 576, { shippedOn: null })], points(["2026-12-03", 0, 576], ["2026-12-05", 576, 0]));
    assert.equal(match.intervals[0]!.explained, false);
    assert.equal(match.intervals[0]!.delivered.length, 0);
  });

  it("allows small rounding when matching", () => {
    const match = run([po("#B-6", "2026-11-10", 576)], points(["2026-12-03", 0, 575], ["2026-12-05", 575, 0]));
    assert.equal(match.seed?.unexplained, 0);
    assert.equal(match.intervals[0]!.delivered.length, 1);
  });
});

describe("KEHE PO lead times", () => {
  it("takes the median per DC, one per PO and report", () => {
    const delivery = (poId: string, leadDays: number) => ({ poId, poName: poId, dcCode: "55", upc: UPC, poDate: "2026-11-01", receivedOn: `2026-12-${String(leadDays).padStart(2, "0")}`, units: 1, leadDays, partial: false });
    const [lead] = leadTimes([delivery("a", 16), delivery("a", 16), delivery("b", 20), delivery("c", 30)]);
    assert.deepEqual(lead, { dcCode: "55", deliveries: 3, typicalDays: 20, minDays: 16, maxDays: 30 });
  });

  it("expects a PO 3 to 6 weeks out until the DC has two measured deliveries", () => {
    assert.deepEqual(expectedArrival("2026-12-21", undefined), { from: "2027-01-11", to: "2027-02-01", measured: false });
    const lead = { dcCode: "55", deliveries: 2, typicalDays: 17, minDays: 16, maxDays: 17 };
    assert.deepEqual(expectedArrival("2026-12-21", lead), { from: "2027-01-06", to: "2027-01-07", measured: true });
    assert.equal(expectedArrival("2026-12-21", { ...lead, deliveries: 1 }).measured, false);
  });
});

describe("KEHE PO report", () => {
  it("counts deliveries, cancellations and unexplained changes per DC", async () => {
    const { buildKehePoReport } = await import("@/lib/supply/kehe-po-report");
    const delivered = run([po("#B-1", "2026-11-20", 576)], points(["2026-12-03", 0, 576], ["2026-12-05", 576, 0], ["2026-12-07", 500, 300]));
    const report = buildKehePoReport([delivered], () => "Douglasville, GA-55", () => "Pina Colada");
    assert.deepEqual(report.events.map((event) => [event.kind, event.units, event.poNames]), [
      ["delivered", 576, ["#B-1"]],
      ["unexplained-rise", 300, []],
    ]);
    assert.equal(report.totals.delivered, 1);
    assert.equal(report.totals.unexplainedRises, 1);
    assert.equal(report.checks[0]!.reports, 3);
    assert.equal(report.checks[0]!.matching, 2);
    assert.equal(report.checks[0]!.lead?.typicalDays, 15);
  });
});

describe("open KEHE POs", () => {
  async function build(pos: KehePo[], series: PoPoint[]) {
    const { openKehePos } = await import("@/lib/supply/kehe-po-report");
    const match = run(pos, series);
    return openKehePos({
      matches: [match],
      outside: [],
      pos,
      leads: [],
      dcLabel: () => "Douglasville, GA-55",
      skuLabel: () => "Pina Colada",
    });
  }

  it("lists booked and not-yet-booked POs with the 3 to 6 week window, leaving out delivered ones", async () => {
    const pos = [
      po("#B-1", "2026-11-20", 576),
      po("#B-2", "2026-11-28", 288, { shippedOn: null }),
      po("#B-3", "2026-12-08", 864, { shippedOn: null }),
    ];
    const { openPos, byRow } = await build(pos, points(["2026-12-01", 100, 864], ["2026-12-05", 600, 288]));
    assert.deepEqual(openPos.map((open) => [open.poName, open.booked, open.expected.from, open.expected.to]), [
      ["#B-2", true, "2026-12-19", "2027-01-09"],
      ["#B-3", false, "2026-12-29", "2027-01-19"],
    ]);
    assert.equal(byRow.get(`55|${UPC}`)![0]!.poName, "#B-2");
  });

  it("shows what is left of a partly received PO", async () => {
    const { openPos } = await build([po("#B-1", "2026-11-20", 576)], points(["2026-12-01", 0, 576], ["2026-12-03", 200, 288]));
    assert.equal(openPos[0]!.partlyReceived, true);
    assert.deepEqual(openPos[0]!.lines.map((line) => [line.units, line.ordered]), [[288, 576]]);
  });

  it("leaves out cancelled POs", async () => {
    const { openPos } = await build([po("#B-1", "2026-11-20", 0, { stage: CANCELLED, firstUnits: 576 })], points(["2026-12-01", 0, 0], ["2026-12-03", 0, 0]));
    assert.equal(openPos.length, 0);
  });
});

describe("withToday", () => {
  it("marks POs open more than 6 weeks Late and rows that run out before the next PO arrives", async () => {
    const { withToday } = await import("@/lib/supply/dc-supply");
    const next = { poId: "1", poName: "#B-1", units: 576, from: "2027-01-10", to: "2027-01-31", measured: false };
    const row = { arkWeeksOnHand: 1, nextDelivery: next, openPos: [next], flags: [] as string[], runsOutBeforeDelivery: null };
    const later = { ...row, arkWeeksOnHand: 5 };
    const none = { ...row, nextDelivery: null, openPos: [] };
    const openPo = (poDate: string) => ({ poId: poDate, poName: poDate, poDate, daysOpen: null, late: false });
    const report = {
      rows: [row, later, none],
      po: { openPos: [openPo("2026-11-10"), openPo("2026-11-20")] },
    } as unknown as Parameters<typeof withToday>[0];
    const live = withToday(report, "2026-12-24");
    assert.deepEqual(live.rows.map((value) => value.runsOutBeforeDelivery), [true, false, null]);
    assert.deepEqual(live.rows[0]!.flags, ["runs-out"]);
    assert.deepEqual(live.po!.openPos.map((open) => [open.daysOpen, open.late]), [[44, true], [34, false]]);
  });
});

describe("KEHE PO matching edge cases", () => {
  it("seeds an active PO over a cancelled one of the same size", () => {
    const match = run(
      [po("#B-1", "2026-11-10", 576), po("#B-2", "2026-11-20", 0, { stage: CANCELLED, firstUnits: 576 })],
      points(["2026-12-01", 100, 576], ["2026-12-03", 640, 0]),
    );
    assert.deepEqual(match.intervals[0]!.delivered.map((receipt) => receipt.segment.poName), ["#B-1"]);
    assert.equal(match.intervals[0]!.cancelled.length, 0);
  });

  it("books a later PO when an earlier one was cancelled before KEHE booked it", () => {
    const match = run(
      [po("#B-1", "2026-12-02", 0, { stage: CANCELLED, firstUnits: 100, shippedOn: null }), po("#B-2", "2026-12-04", 200, { shippedOn: null })],
      points(["2026-12-01", 50, 0], ["2026-12-05", 40, 200]),
    );
    assert.equal(match.intervals[0]!.explained, true);
    assert.deepEqual(match.intervals[0]!.added.map((segment) => segment.poName), ["#B-2"]);
  });

  it("books the PO KEHE booked when two share a date", () => {
    const match = run(
      [po("#B-1", "2026-12-04", 200, { shippedOn: null }), po("#B-2", "2026-12-04", 300, { shippedOn: null })],
      points(["2026-12-01", 50, 0], ["2026-12-05", 40, 300]),
    );
    assert.deepEqual(match.intervals[0]!.added.map((segment) => segment.poName), ["#B-2"]);
    assert.equal(match.segments.find((state) => state.segment.poName === "#B-1")!.status, "pending");
  });
});

describe("runs out before PO arrives, stock already out", () => {
  it("flags a row with nothing on hand even when the PO window has started", async () => {
    const { withToday } = await import("@/lib/supply/dc-supply");
    const next = { poId: "1", poName: "#B-1", units: 288, from: "2026-12-10", to: "2026-12-30", measured: false };
    const row = { onHand: 0, arkWeeksOnHand: 0, nextDelivery: next, openPos: [next], flags: [] as string[], runsOutBeforeDelivery: null };
    const stocked = { ...row, onHand: 500, arkWeeksOnHand: 3 };
    const report = { rows: [row, stocked], po: null } as unknown as Parameters<typeof withToday>[0];
    assert.deepEqual(withToday(report, "2026-12-24").rows.map((value) => value.runsOutBeforeDelivery), [true, false]);
  });
});
