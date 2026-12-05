import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  dsdPartnerFromHubSpotOrder,
  hubspotOrderShipDate,
  isHubSpotDsdReturn,
  pickHubSpotRetailerCompany,
  retailerLabelFromOrderKey,
} from "@/lib/sources/hubspot-order-map";

describe("hubspotOrderShipDate", () => {
  it("prefers fulfilled, then processed, not HubSpot create time", () => {
    assert.equal(
      hubspotOrderShipDate({
        fulfilled_date: "2025-05-06",
        hs_processed_date: "2025-05-05T19:58:50Z",
        hs_createdate: "2026-11-29T00:58:11.536Z",
      }),
      "2025-05-06",
    );
    assert.equal(
      hubspotOrderShipDate({
        fulfilled_date: null,
        hs_processed_date: "2026-01-10T17:00:00Z",
        hs_createdate: "2026-11-29T00:58:11.536Z",
      }),
      "2026-01-10",
    );
  });
});

describe("dsdPartnerFromHubSpotOrder", () => {
  it("parses Source Store and dsd_order_key, mapping INFD/SMNR together", () => {
    assert.equal(
      dsdPartnerFromHubSpotOrder({ sourceStore: "DSD – Briggs Distributing" }),
      "briggs",
    );
    assert.equal(dsdPartnerFromHubSpotOrder({ sourceStore: "DSD – INFD" }), "infd");
    assert.equal(dsdPartnerFromHubSpotOrder({ dsdOrderKey: "DSD-R|Alabev|54924655252|2026-11-02" }), "alabev");
    assert.equal(dsdPartnerFromHubSpotOrder({ dsdOrderKey: "DSD|SMNR|1|2026-01-01" }), "infd");
    assert.equal(dsdPartnerFromHubSpotOrder({ sourceStore: "DSD – Premier Island Brokerage" }), "premier-island");
  });
});

describe("pickHubSpotRetailerCompany", () => {
  it("picks the store over a chain when the KEHE key names the door", () => {
    const id = pickHubSpotRetailerCompany(
      [
        { id: "1", name: "Foodtown", industryType: "Conventional Grocery" },
        { id: "2", name: "Foodtown #587", industryType: "Conventional Grocery" },
        { id: "3", name: "KEHE Distributors, LLC", industryType: "Mainline Distributor" },
      ],
      "KEHE|2026-01-10|FOODTOWN #587",
    );
    assert.equal(id, "2");
  });

  it("matches token overlap when the key is a place name", () => {
    const id = pickHubSpotRetailerCompany(
      [
        { id: "1", name: "Finn's Food For Thought", industryType: "Independent Grocery" },
        { id: "2", name: "Food For Thought Holdings", industryType: "Mainline Distributor" },
      ],
      "KEHE|2026-01-10|FOOD FOR THOUGHT - MARATHON, FL",
    );
    assert.equal(id, "1");
  });

  it("picks the store over Rep Rally when both are linked", () => {
    assert.equal(
      pickHubSpotRetailerCompany(
        [
          { id: "1", name: "Rep Rally", industryType: null },
          { id: "2", name: "Cork & Brew Market", industryType: "Liquor" },
        ],
        null,
      ),
      "2",
    );
    assert.equal(pickHubSpotRetailerCompany([{ id: "1", name: "Rep Rally", industryType: null }], null), null);
  });
});

describe("returns and keys", () => {
  it("flags DSD-R names", () => {
    assert.equal(isHubSpotDsdReturn("#DSD-R-00074"), true);
    assert.equal(isHubSpotDsdReturn("#DSD-02585"), false);
    assert.equal(retailerLabelFromOrderKey("KEHE|2026-01-10|FOOD FOR THOUGHT - MARATHON, FL"), "FOOD FOR THOUGHT - MARATHON, FL");
    assert.equal(retailerLabelFromOrderKey("DSD|Briggs|61611036975|2025-12-29"), "");
  });
});
