import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  dsdPartnerFromHubSpotOrder,
  hubspotOrderIsExcluded,
  hubspotKeheFill,
  hubspotOrderMoney,
  hubspotOrderShipDate,
  hubspotProductRevenue,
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

describe("hubspot order money", () => {
  it("keeps payment pending and zeros cancelled, voided, and refunded", () => {
    assert.equal(hubspotOrderIsExcluded({ hs_payment_status: "Payment Pending", hs_is_canceled: "false" }), false);
    assert.equal(hubspotOrderIsExcluded({ hs_payment_status: "Partially Refunded", hs_is_canceled: "false" }), false);
    assert.equal(hubspotOrderIsExcluded({ hs_payment_status: "Paid", hs_is_canceled: "true" }), true);
    assert.equal(hubspotOrderIsExcluded({ hs_payment_status: "Refunded" }), true);
    assert.equal(hubspotOrderIsExcluded({ hs_payment_status: "Voided" }), true);
    assert.equal(hubspotOrderMoney({ hs_total_price: "445.56", hs_is_canceled: "true" }).revenue, 0);
    assert.equal(hubspotOrderMoney({ hs_total_price: "238.28", hs_payment_status: "Payment Pending" }).revenue, 238.28);
  });

  it("uses subtotal for sku dollars and otherwise subtracts shipping and tax", () => {
    assert.equal(
      hubspotProductRevenue({ hs_total_price: "238.28", hs_subtotal_price: "215.28", hs_shipping_cost: "23" }),
      215.28,
    );
    assert.equal(
      hubspotProductRevenue({ hs_total_price: "238.28", hs_shipping_cost: "20", hs_tax: "3" }),
      215.28,
    );
    assert.equal(hubspotOrderMoney({ hs_total_price: "238.28", hs_shipping_cost: "23" }).shippingCost, 23);
  });
});

describe("hubspotKeheFill", () => {
  it("prefers kehe product dollars and keeps a blank ship as zero", () => {
    const fill = hubspotKeheFill({
      kehe_product_ordered: "287.28",
      kehe_product_shipped: "",
      product_ordered: "1",
      product_shipped: "1",
      hs_external_created_date: "2025-08-02",
      hs_processed_date: "2025-08-09",
      hs_createdate: "2026-11-29",
      hs_pipeline: "971689544",
      hs_pipeline_stage: "1508836188",
    });
    assert.equal(fill.productOrdered, 287.28);
    assert.equal(fill.productShipped, 0);
    assert.equal(fill.reportWeek, "2025-08-02");
    assert.equal(fill.pipelineId, "971689544");
    assert.equal(fill.pipelineStage, "1508836188");
  });

  it("uses processed date when external created is empty, and skips dollars that were not read", () => {
    const fill = hubspotKeheFill({
      hs_processed_date: "2025-08-02T17:00:00Z",
      hs_createdate: "2026-11-29T00:58:11.536Z",
    });
    assert.equal(fill.dollarsRead, false);
    assert.equal(fill.productOrdered, null);
    assert.equal(fill.productShipped, null);
    assert.equal(fill.reportWeek, "2025-08-02");
  });
});

describe("dsdPartnerFromHubSpotOrder", () => {
  it("prefers the order DSD partner, then the company DSD Partner", () => {
    assert.equal(
      dsdPartnerFromHubSpotOrder({
        orderPartner: "Briggs Distributing",
        companyPartner: "Elite Brands",
        sourceStore: "DSD – LAD",
      }),
      "briggs",
    );
    assert.equal(
      dsdPartnerFromHubSpotOrder({ companyPartner: "Elite Brands", sourceStore: "DSD – LAD" }),
      "elite-brands",
    );
  });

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
    assert.equal(
      pickHubSpotRetailerCompany(
        [
          { id: "1", name: "Faire", industryType: null },
          { id: "2", name: "Cork & Brew Market", industryType: "Liquor" },
        ],
        null,
      ),
      "2",
    );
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
