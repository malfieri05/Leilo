import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lineNameKey, parseSkuCrosswalk } from "@/lib/sources/sku-crosswalk";
import { mapHubSpotOrderLines, parseHubSpotSkuMap } from "@/lib/sources/hubspot-line-item-map";

const crosswalk = [
  [
    "Master SKU",
    "Product Type",
    "Flavor",
    "Format",
    "KEHE Orders line item",
    "DSD to Retailer Orders line item",
    "Order Pipeline line items (paid)",
    "Order Pipeline line items ($0 samples)",
    "POD flavors",
    "POD type",
    "Status",
  ],
  ["Pina Colada – 4-Pack", "Cans/RTDs", "Pina Colada", "4-Pack", "48 fo kava pina colada rtd 4pk", "—", "single carton (4-pack) | pina colada", "sample single carton (4-pack) | pina colada", "Pina Colada", "Can", "Active"],
  ["Kava Extract (bulk/sample)", "Kava Extract", "Unflavored", "Extract", "—", "—", "noble kava extract (25kg)\nkava extract (1kg)", "", "", "", "Active"],
  ["Mocktail Variety", "Cans/RTDs", "MM / PC / LM", "Variety Pack", "—", "—", "", "", "Moscow Mule; Pina Colada; Lime Margarita", "Can", "Active"],
];
const keheDsd = [
  ["Pipeline", "Line item name", "Master SKU", "Product Type"],
  ["DSD to Retailer Orders", "dsd – pina colada 12oz can (4-pack case)", "Pina Colada – 4-Pack", "Cans/RTDs"],
];
const orderPipeline = [
  ["Line item name", "Product Type", "Master SKU", "Line type"],
  ["kava extract (1kg)", "Kava Extract", "Kava Extract (bulk/sample)", "Product (paid)"],
  ["pos - banner", "—", "— (not a product SKU)", "POS / marketing"],
];

describe("SKU crosswalk sheet", () => {
  it("reads Master SKUs and every line item name by pipeline", () => {
    const sheet = parseSkuCrosswalk({ crosswalk, keheDsd, orderPipeline });
    assert.deepEqual(sheet.skus.map((sku) => sku.masterSku), ["Pina Colada – 4-Pack", "Kava Extract (bulk/sample)", "Mocktail Variety"]);
    const names = sheet.lines.map((line) => `${line.pipeline}|${line.lineName}|${line.lineType}`).sort();
    assert.deepEqual(names, [
      "DSD to Retailer Orders|dsd – pina colada 12oz can (4-pack case)|Product (paid)",
      "KEHE Orders|48 fo kava pina colada rtd 4pk|Product (paid)",
      "Order Pipeline|kava extract (1kg)|Product (paid)",
      "Order Pipeline|noble kava extract (25kg)|Product (paid)",
      "Order Pipeline|pos - banner|POS / marketing",
      "Order Pipeline|sample single carton (4-pack) | pina colada|Sample ($0)",
      "Order Pipeline|single carton (4-pack) | pina colada|Product (paid)",
    ]);
    assert.deepEqual(sheet.conflicts, []);
  });

  it("keeps the line tab when a crosswalk cell disagrees, and reports it", () => {
    const sheet = parseSkuCrosswalk({
      crosswalk: [crosswalk[0], ["Kava Flakes", "Kava Flakes", "Unflavored", "Flakes", "—", "—", "kava extract (1kg)", "", "", "", "Active"]],
      keheDsd,
      orderPipeline,
    });
    assert.equal(sheet.lines.find((line) => line.lineName === "kava extract (1kg)")?.masterSku, "Kava Extract (bulk/sample)");
    assert.equal(sheet.conflicts.length, 1);
  });

  it("reads POD flavors, POD type and Status from the sheet", () => {
    const sheet = parseSkuCrosswalk({ crosswalk, keheDsd, orderPipeline });
    const [pack, extract, mocktail] = sheet.skus;
    assert.deepEqual([pack.podFlavors, pack.podType, pack.status], [["Pina Colada"], "Can", "Active"]);
    assert.deepEqual([extract.podFlavors, extract.podType], [[], ""]);
    assert.deepEqual(mocktail.podFlavors, ["Moscow Mule", "Pina Colada", "Lime Margarita"]);
  });

  it("refuses a sheet with no POD columns", () => {
    const old = crosswalk.map((row) => row.slice(0, 8));
    assert.throws(() => parseSkuCrosswalk({ crosswalk: old, keheDsd, orderPipeline }), /POD flavors/);
  });

  it("matches names case-insensitively, ignoring extra spaces", () => {
    assert.equal(lineNameKey("  Noble Kava Extract  (1KG) "), "noble kava extract (1kg)");
  });
});

describe("HubSpot line names are kept at ingest", () => {
  const map = parseHubSpotSkuMap({
    lineItems: [
      "Pipeline,Line item name,Product Type,Master SKU,Default line type,Cans / sticks per qty,Flavor,Variety recipe,Notes",
      "Order Pipeline,classic variety (36-pack),Cans/RTDs,Classic Variety,Paid (Sample if $0),36,,Classic Variety,",
    ].join("\n"),
    variety: [
      "Recipe,Cans / sticks per pack,Raspberry Hibiscus,Blackberry Orange,Tangerine Mango",
      "Classic Variety,36,12,12,12",
    ].join("\n"),
  });

  it("stores the pack's name on each flavor line, and the raw name on unmapped lines", () => {
    const lines = mapHubSpotOrderLines(
      {
        orderName: "#B-1001",
        revenue: 120,
        lines: [
          { name: "Classic Variety (36-pack)", quantity: 1, amount: 90 },
          { name: "New Thing", quantity: 1, amount: 30 },
        ],
      },
      map,
    );
    assert.deepEqual(
      lines.map((line) => [line.sku, line.lineName, line.linePipeline]),
      [
        ["Raspberry Hibiscus – Single Can", "Classic Variety (36-pack)", "Order Pipeline"],
        ["Blackberry Orange – Single Can", "Classic Variety (36-pack)", "Order Pipeline"],
        ["Tangerine Mango – Single Can", "Classic Variety (36-pack)", "Order Pipeline"],
        ["New Thing", "New Thing", "Order Pipeline"],
      ],
    );
    assert.equal(lines.reduce((sum, line) => sum + (line.revenue ?? 0), 0), 120);
  });
});
