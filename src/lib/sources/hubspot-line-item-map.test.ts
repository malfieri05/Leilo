import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  mapHubSpotOrderLines,
  mappingPipeline,
  parseHubSpotSkuMap,
  stampKeheCases,
} from "@/lib/sources/hubspot-line-item-map";

const map = parseHubSpotSkuMap({
  lineItems: readFileSync("fixtures/hubspot-sku-map/line-item-mapping.csv", "utf8"),
  variety: readFileSync("fixtures/hubspot-sku-map/variety-routing.csv", "utf8"),
});

describe("mappingPipeline", () => {
  it("uses order-name prefixes, not HubSpot Deals", () => {
    assert.equal(mappingPipeline("#B-16420"), "Order Pipeline");
    assert.equal(mappingPipeline("#K-123"), "KEHE Orders");
    assert.equal(mappingPipeline("#DSD-1"), "DSD to Retailer Orders");
    assert.equal(mappingPipeline("#DSD-R-9"), "DSD to Retailer Orders");
  });
});

describe("mapHubSpotOrderLines", () => {
  it("falls back to the order name when HubSpot sent no lines", () => {
    const lines = mapHubSpotOrderLines({ orderName: "#B-1", revenue: 50, lines: null }, map);
    assert.deepEqual(lines, [{ sku: "#B-1", productType: null, quantity: 1, revenue: 50 }]);
  });

  it("keeps shipping out of the fallback sku line and drops a shipping line", () => {
    const fallback = mapHubSpotOrderLines({ orderName: "#B-1", revenue: 238.28, productRevenue: 215.28, lines: null }, map);
    assert.equal(fallback[0]?.revenue, 215.28);
    const lines = mapHubSpotOrderLines(
      {
        orderName: "#B-16420",
        revenue: 130.64,
        lines: [
          { name: "Variety Packs (36-Pack) | Classic Variety", quantity: 1, amount: 107.64 },
          { name: "Shipping", quantity: 1, amount: 23 },
        ],
      },
      map,
    );
    assert.equal(lines.length, 3);
    assert.equal(lines.some((line) => /shipping/i.test(line.sku ?? "")), false);
  });

  it("stamps KEHE cases on the first line only", () => {
    const lines = stampKeheCases(
      [
        { sku: "A", productType: "A", quantity: 1, revenue: 10 },
        { sku: "B", productType: "B", quantity: 1, revenue: 20 },
      ],
      12,
      8,
    );
    assert.equal(lines[0]?.casesOrdered, 12);
    assert.equal(lines[0]?.casesShipped, 8);
    assert.equal(lines[1]?.casesOrdered, undefined);
  });

  it("splits a Classic Variety 36-pack into three flavors", () => {
    const lines = mapHubSpotOrderLines(
      {
        orderName: "#B-16420",
        revenue: 107.64,
        lines: [{ name: "Variety Packs (36-Pack) | Classic Variety", quantity: 1, amount: 107.64 }],
      },
      map,
    );
    assert.equal(lines.length, 3);
    assert.deepEqual(
      lines.map((line) => [line.sku, line.quantity, line.revenue]),
      [
        ["Raspberry Hibiscus – Single Can", 12, 35.88],
        ["Blackberry Orange – Single Can", 12, 35.88],
        ["Tangerine Mango – Single Can", 12, 35.88],
      ],
    );
  });

  it("scales the same Classic shares onto a 72-pack", () => {
    const lines = mapHubSpotOrderLines(
      {
        orderName: "#B-2",
        revenue: 200,
        lines: [{ name: "variety packs (72-pack) | classic variety (72-pack)", quantity: 1, amount: 200 }],
      },
      map,
    );
    assert.equal(lines.every((line) => line.quantity === 24), true);
    assert.equal(lines.reduce((sum, line) => sum + (line.revenue ?? 0), 0), 200);
  });

  it("treats KEHE 4-pack qty as 24 cans on the 4-pack SKU", () => {
    const lines = mapHubSpotOrderLines(
      {
        orderName: "#K-99",
        revenue: 54.12,
        lines: [{ name: "48 fo kava rasp hbscs rtd 4pk (850031385740)", quantity: 1, amount: 54.12 }],
      },
      map,
    );
    assert.deepEqual(lines, [
      {
        sku: "Raspberry Hibiscus – 4-Pack",
        productType: "Raspberry Hibiscus – 4-Pack",
        quantity: 24,
        revenue: 54.12,
        lineName: "48 fo kava rasp hbscs rtd 4pk (850031385740)",
        linePipeline: "KEHE Orders",
      },
    ]);
  });

  it("keeps DSD qty in cans and rolls Tango Berry up to Tangerine Mango", () => {
    const dsd = mapHubSpotOrderLines(
      {
        orderName: "#DSD-1",
        revenue: 10,
        lines: [{ name: "dsd – tangerine mango 12oz can (12-pack case)", quantity: 5, amount: 10 }],
      },
      map,
    );
    assert.equal(dsd[0]?.sku, "Tangerine Mango – Single Can");
    assert.equal(dsd[0]?.quantity, 5);

    const tango = mapHubSpotOrderLines(
      {
        orderName: "#B-3",
        revenue: 4.99,
        lines: [{ name: "single can - tango berry", quantity: 1, amount: 4.99 }],
      },
      map,
    );
    assert.equal(tango[0]?.sku, "Tangerine Mango – Single Can");
    assert.equal(tango[0]?.quantity, 1);
  });

  it("zeros sample dollars, drops merch, and keeps unknown names", () => {
    const lines = mapHubSpotOrderLines(
      {
        orderName: "#B-4",
        revenue: 40,
        lines: [
          { name: "sample single can | raspberry hibiscus", quantity: 1, amount: 0 },
          { name: "hoodie | l", quantity: 1, amount: 40 },
          { name: "brand new flavor (12-pack)", quantity: 1, amount: 31.92 },
        ],
      },
      map,
    );
    assert.deepEqual(
      lines.map((line) => [line.sku, line.quantity, line.revenue]),
      [
        ["Raspberry Hibiscus – Single Can", 1, 0],
        ["brand new flavor (12-pack)", 1, 31.92],
      ],
    );
  });
});
