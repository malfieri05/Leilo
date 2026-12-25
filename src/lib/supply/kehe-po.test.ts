import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dcFromAddress, dcFromNote, isPoCancelled, kehePoDc, kehePoProblems, poStageLabel, type KehePo } from "@/lib/supply/kehe-po";
import { kehePoLine } from "@/lib/supply/kehe-po-load";

const SHIPPED = "aa99e8d0-c1d5-4071-b915-d240bbb1aed9";
const CANCELLED = "3c85a297-e9ce-400b-b42e-9f16853d69d6";

function po(overrides: Partial<KehePo> = {}): KehePo {
  return {
    objectId: "1",
    name: "#B-16724",
    poDate: "2026-12-21",
    stage: SHIPPED,
    canceled: false,
    shippedOn: "2026-12-07",
    note: "DC55",
    shipCity: "Douglasville",
    shipState: "GA",
    lines: [],
    ...overrides,
  };
}

describe("KEHE PO DC", () => {
  it("reads the DC from Notes in any common spelling", () => {
    for (const note of ["DC55", "DC 55", "dc55", "DC-55", "PO for dc 55, rush", "KEHE DC#55"]) {
      assert.equal(dcFromNote(note), "55", note);
    }
    assert.equal(dcFromNote("DC1"), "01");
    assert.equal(dcFromNote("DC 01"), "01");
  });

  it("names no DC when Notes name none, an unknown DC, or two DCs", () => {
    assert.equal(dcFromNote(null), null);
    assert.equal(dcFromNote("Call before delivery"), null);
    assert.equal(dcFromNote("DC 33/41"), null);
    assert.equal(dcFromNote("DC 33, 41"), null);
    assert.equal(dcFromNote("DC 41/41"), "41");
    assert.equal(dcFromNote("PO 3035708\nDC 12"), "12");
    assert.equal(dcFromNote("DC77"), null);
    assert.equal(dcFromNote("DC55 or DC19"), null);
    assert.equal(dcFromNote("DC550"), null);
  });

  it("falls back to the shipping address, checking the state", () => {
    assert.equal(dcFromAddress("Ellettsville", "IN"), "16");
    assert.equal(dcFromAddress("Hialeah", "FL"), "31");
    assert.equal(dcFromAddress("Goodyear", "AZ"), "14");
    assert.equal(dcFromAddress("Fort Worth", "TX"), "19");
    assert.equal(dcFromAddress("Aurora", "CO"), "12");
    assert.equal(dcFromAddress("Aurora", "IL"), null);
    assert.equal(dcFromAddress("Chicago", "IL"), null);
    assert.equal(dcFromAddress(null, null), null);
  });

  it("prefers Notes over the address", () => {
    assert.deepEqual(kehePoDc(po({ note: "DC19", shipCity: "Douglasville" })), { code: "19", source: "note" });
    assert.deepEqual(kehePoDc(po({ note: null })), { code: "55", source: "address" });
    assert.equal(kehePoDc(po({ note: null, shipCity: "Chicago", shipState: "IL" })), null);
  });
});

describe("KEHE PO lines and status", () => {
  it("maps lines to stock report units: 4-pack lines count cans, the report counts packs", () => {
    const pack = kehePoLine({ lineName: "Single Carton (4-Pack) | Pina Colada", masterSku: "Pina Colada – 4-Pack", lineType: "Product (paid)", upc: "850031385757", quantity: 288, firstQuantity: null, perUnit: 4 });
    assert.equal(pack.units, 72);
    assert.equal(pack.firstUnits, 72);
    assert.equal(pack.mapping, "upc");
    const reduced = kehePoLine({ lineName: "Single Can | Lime Margarita", masterSku: "Lime Margarita – Single Can", lineType: "Product (paid)", upc: "850031385658", quantity: 0, firstQuantity: 864, perUnit: 1 });
    assert.equal(reduced.units, 0);
    assert.equal(reduced.firstUnits, 864);
  });

  it("says why a line has no UPC", () => {
    const base = { quantity: 12, firstQuantity: null, perUnit: 1 };
    assert.equal(kehePoLine({ ...base, lineName: "Mystery", masterSku: null, lineType: "", upc: null }).mapping, "no-crosswalk");
    assert.equal(kehePoLine({ ...base, lineName: "Variety Sampler (12-Pack)", masterSku: "Variety Sampler", lineType: "Product (paid)", upc: null }).mapping, "no-upc");
    assert.equal(kehePoLine({ ...base, lineName: "SAMPLE Single Can | Moscow Mule", masterSku: "Moscow Mule – Single Can", lineType: "Sample ($0)", upc: "860003308219" }).mapping, "sample");
  });

  it("lists a PO with no DC or an unmapped line, and nothing for a clean PO", () => {
    const line = (name: string, mapping: "upc" | "no-crosswalk" | "no-upc") => ({ lineName: name, masterSku: mapping === "no-crosswalk" ? null : "Variety Sampler", upc: mapping === "upc" ? "1" : null, units: 1, firstUnits: 1, mapping });
    assert.deepEqual(kehePoProblems(po({ lines: [line("Single Can | Moscow Mule", "upc")] })), []);
    const problems = kehePoProblems(po({ note: null, shipCity: "Chicago", shipState: "IL", lines: [line("Mystery", "no-crosswalk"), line("Variety Sampler (12-Pack)", "no-upc")] }));
    assert.equal(problems.length, 3);
    assert.match(problems[0]!, /No DC.*Chicago, IL/);
    assert.match(problems[1]!, /not on the SKU crosswalk/);
    assert.match(problems[2]!, /no KEHE stock report UPC/);
  });

  it("treats the Cancelled stage and Is Canceled as cancelled", () => {
    assert.equal(isPoCancelled(po({ stage: CANCELLED })), true);
    assert.equal(isPoCancelled(po({ canceled: true })), true);
    assert.equal(isPoCancelled(po()), false);
    assert.equal(poStageLabel(po()), "Shipped");
    assert.equal(poStageLabel(po({ canceled: true })), "Cancelled");
  });
});

describe("queryKehePos", () => {
  it("adds up lines with the same name before comparing them with the change log", async () => {
    const { queryKehePos } = await import("@/lib/supply/kehe-po-load");
    const line = {
      id: "1",
      name: "#B-1",
      po_date: "2026-12-01",
      stage: SHIPPED,
      shipped_on: null,
      ship_city: null,
      ship_state_code: null,
      note: "DC55",
      canceled: false,
      line_name: "Single Can | Pina Colada",
      quantity: 288,
      master_sku: "Pina Colada – Single Can",
      line_type: "Product",
      format: "Single Can",
      upc: "850031385009",
    };
    const sql = {
      query: async (text: string) => (text.includes("kehe_po_changes") ? [{ id: "1", lines: { "Single Can | Pina Colada": 576 } }] : [line, line]),
    } as unknown as Parameters<typeof queryKehePos>[0];
    const [found] = await queryKehePos(sql, "org", "2026-11-01");
    assert.equal(found!.lines.length, 1);
    assert.equal(found!.lines[0]!.units, 576);
    assert.equal(found!.lines[0]!.firstUnits, 576);
  });
});
