import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { splitCsv } from "@/lib/sources/fields";
import { isLtlB2bOrderId, ltlShipmentsFromRecords, transitDays } from "@/lib/sources/ltl/parse-kehe-tab";
import { carrierTrackingUrl } from "@/lib/sources/fields";
import { POS_TAG_REGEX, SAMPLE_TAG_REGEX } from "@/lib/sources/revenue-classification";

function records(text: string) {
  const table = splitCsv(text);
  const headers = table[0] ?? [];
  return table.slice(1).map((row) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (!header) return;
      record[header] = row[index] ?? "";
    });
    return record;
  });
}

describe("LTL BOLs tab", () => {
  it("keeps B- and #B- orders and drops other ids", () => {
    const text = readFileSync("fixtures/ltl-kehe-sample.csv", "utf8");
    const shipments = ltlShipmentsFromRecords(records(text));
    const ids = shipments.map((row) => row.orderExternalId);
    assert.deepEqual(ids, ["#B-3335", "#B-1155", "#B-9001"]);
    assert.equal(isLtlB2bOrderId("B-1155"), true);
    assert.equal(isLtlB2bOrderId("#B-3335"), true);
    assert.equal(isLtlB2bOrderId("FBA16T26PJG0"), false);
  });

  it("stores the tracking URL and a 21-day window after a delivered ship date", () => {
    const text = readFileSync("fixtures/ltl-kehe-sample.csv", "utf8");
    const shipments = ltlShipmentsFromRecords(records(text));
    const delivered = shipments.find((row) => row.orderExternalId === "#B-3335");
    assert.equal(delivered?.status, "delivered");
    assert.equal(delivered?.deliveredAt, "2023-09-01");
    assert.equal(delivered?.relevantUntil, "2023-09-22");
    assert.equal(delivered?.trackingUrl, "https://www.fedex.com/fedextrack/?trknbr=773288690610");
    assert.equal(delivered?.trackingNumber, "773288690610");
    assert.equal(delivered?.destination, "OTD");

    const open = shipments.find((row) => row.orderExternalId === "#B-9001");
    assert.equal(open?.status, "in_transit");
    assert.equal(open?.deliveredAt, null);
    assert.equal(open?.relevantUntil, null);
    assert.equal(open?.trackingNumber, "0492517466");
    assert.equal(open?.proNumber, "0492517466");
    assert.equal(open?.bol, "182546598");
    assert.equal(open?.shipDate, "2026-11-01");
  });

  it("stores ship, land, and transit days", () => {
    const [row] = ltlShipmentsFromRecords([
      {
        "Order #": "#B-1",
        Status: "Delivered",
        Ship: "1/1/26",
        Land: "1/6/26",
        Carrier: "Estes",
        BOL: "111",
        PRO: "222",
        Tracking: "https://example.com/track",
      },
    ]);
    assert.equal(row?.shipDate, "2026-01-01");
    assert.equal(row?.landDate, "2026-01-06");
    assert.equal(row?.bol, "111");
    assert.equal(row?.proNumber, "222");
    assert.equal(transitDays(row?.shipDate, row?.landDate), 5);
    assert.equal(transitDays(row?.shipDate, null), null);
  });
});

describe("tracking tags", () => {
  it("builds FedEx tracking links from carrier codes", () => {
    const url = carrierTrackingUrl("fedex", "773288690610");
    assert.match(url ?? "", /fedex\.com\/fedextrack/);
    assert.match(url ?? "", /773288690610/);
  });

  it("matches sample and POS as whole tags", () => {
    const sample = new RegExp(SAMPLE_TAG_REGEX, "i");
    const pos = new RegExp(POS_TAG_REGEX, "i");
    assert.match("sample", sample);
    assert.match("POS, merch", pos);
    assert.doesNotMatch("sample", pos);
    assert.doesNotMatch("possible", pos);
    assert.doesNotMatch("sampler", sample);
    assert.doesNotMatch("FBA16T26PJG0", sample);
  });
});
