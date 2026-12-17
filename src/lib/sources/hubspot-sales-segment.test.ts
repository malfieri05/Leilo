import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyHubSpotOverviewOrder, hubspotRetailerPaidSql, hubspotSalesToChannelSql, HUBSPOT_DSD_INDUSTRIES } from "@/lib/sources/hubspot-sales-segment";

describe("classifyHubSpotOverviewOrder", () => {
  it("maps through prefixes without a company", () => {
    assert.equal(classifyHubSpotOverviewOrder({ orderName: "#K-1044", companyName: null, companyIndustryType: null }).segment, "through-kehe");
    assert.equal(classifyHubSpotOverviewOrder({ orderName: "#DSD-88", companyName: "Store", companyIndustryType: "Grocery" }).orderingMethod, "DSD");
    assert.equal(classifyHubSpotOverviewOrder({ orderName: "#U–12", companyName: null, companyIndustryType: null }).segment, "through-unfi");
    assert.equal(classifyHubSpotOverviewOrder({ orderName: "K-9", companyName: null, companyIndustryType: null }).direction, "through");
  });

  it("splits #B- invoices by company name, then industry type", () => {
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "#B-100",
        companyName: "KEHE Distributors, LLC",
        companyIndustryType: "Grocery",
      }).segment,
      "to-kehe",
    );
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "B-200",
        companyName: "UNFI",
        companyIndustryType: "Mainline Distributor",
      }).segment,
      "to-unfi",
    );
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "#B-300",
        companyName: "Acme DSD",
        companyIndustryType: "Regional Distributor",
      }).segment,
      "to-dsd",
    );
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "#B-301",
        companyName: "Smoke Shop Co",
        companyIndustryType: "Smoke/Head Shop",
      }).segment,
      "direct",
    );
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "#B-302",
        companyName: "UNFI Accounts Payable",
        companyIndustryType: "Mainline Distributor",
      }).segment,
      "to-unfi",
    );
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "#B-303",
        companyName: "Cash House",
        companyIndustryType: "Smoke Shop Cash and Carry/Distributor",
      }).segment,
      "to-dsd",
    );
    const direct = classifyHubSpotOverviewOrder({
      orderName: "#B-400",
      companyName: "Corner Store",
      companyIndustryType: "Grocery",
    });
    assert.equal(direct.segment, "direct");
    assert.equal(direct.direction, "direct");
    assert.equal(direct.excludeFromDirect, false);
  });

  it("holds mainline and missing companies out of Direct and TO DSD", () => {
    const mainline = classifyHubSpotOverviewOrder({
      orderName: "#B-500",
      companyName: "National House",
      companyIndustryType: "Mainline Distributor",
    });
    assert.equal(mainline.segment, "unclassified");
    assert.equal(mainline.reviewReason, "mainline_distributor");

    const missing = classifyHubSpotOverviewOrder({
      orderName: "#B-501",
      companyName: null,
      companyIndustryType: null,
    });
    assert.equal(missing.reviewReason, "missing_company_association");
  });

  it("ignores order names outside the overview prefixes", () => {
    assert.equal(
      classifyHubSpotOverviewOrder({ orderName: "#S-1", companyName: "Corner Store", companyIndustryType: "Grocery" }).segment,
      "ignore",
    );
  });

  it("treats the RepRally tag as Direct and keeps the store, not the platform", () => {
    const direct = classifyHubSpotOverviewOrder({
      orderName: "#4AL6NE6FJXCQOZ",
      companyName: "Cork & Brew Market",
      companyIndustryType: "Liquor",
      sourceStore: "florida-leilo.myshopify.com",
      tags: "ParcelDelivery, RepRally, Wholesale",
    });
    assert.equal(direct.segment, "direct");
    assert.equal(direct.excludeFromDirect, false);

    const platform = classifyHubSpotOverviewOrder({
      orderName: "#4AL6NE6FJXCQOZ",
      companyName: "Rep Rally",
      companyIndustryType: null,
      tags: "RepRally",
    });
    assert.equal(platform.segment, "unclassified");
    assert.equal(platform.reviewReason, "reprally_platform_company");

    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "#4AL6NE6FJXCQOZ",
        companyName: "Cork & Brew Market",
        companyIndustryType: "Liquor",
        sourceStore: "florida-leilo.myshopify.com",
      }).segment,
      "ignore",
    );
  });

  it("treats the Faire tag as Direct and keeps the store, not the platform", () => {
    const direct = classifyHubSpotOverviewOrder({
      orderName: "#7NS9W47TRC",
      companyName: "Cork & Brew Market",
      companyIndustryType: "Liquor",
      tags: "$2.77,  Faire,  ParcelDelivery",
    });
    assert.equal(direct.segment, "direct");
    assert.equal(direct.direction, "direct");

    const invoice = classifyHubSpotOverviewOrder({
      orderName: "#7NS9W47TRC",
      companyName: "KEHE Distributors, LLC",
      companyIndustryType: "Grocery",
      tags: "faire",
    });
    assert.equal(invoice.segment, "to-kehe");

    const platform = classifyHubSpotOverviewOrder({
      orderName: "#7NS9W47TRC",
      companyName: "Faire",
      companyIndustryType: null,
      tags: "Faire",
    });
    assert.equal(platform.segment, "unclassified");
    assert.equal(platform.reviewReason, "faire_platform_company");
  });

  it("uses Source Store for through channels when the name has no prefix", () => {
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "Shopify 18422",
        companyName: "Corner Store",
        companyIndustryType: "Grocery",
        sourceStore: "florida-leilo.myshopify.com",
      }).segment,
      "ignore",
    );
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "row-9",
        companyName: "Store",
        companyIndustryType: null,
        sourceStore: "KEHE",
      }).segment,
      "through-kehe",
    );
    assert.equal(
      classifyHubSpotOverviewOrder({
        orderName: "row-9",
        companyName: "Store",
        companyIndustryType: null,
        sourceStore: "DSD – LAD",
      }).segment,
      "through-dsd",
    );
  });

  it("keeps #DSD-R- as through DSD", () => {
    assert.equal(
      classifyHubSpotOverviewOrder({ orderName: "#DSD-R-00074", companyName: "Store", companyIndustryType: null }).segment,
      "through-dsd",
    );
  });

  it("keeps Smoke/Head Shop out of sales-to DSD and matches UNFI inside a company name", () => {
    assert.equal(HUBSPOT_DSD_INDUSTRIES.includes("Smoke Shop" as never), false);
    assert.match(hubspotSalesToChannelSql(), /smoke shop cash and carry\/distributor/);
    assert.match(hubspotSalesToChannelSql(), /\\munfi\\M/);
    assert.doesNotMatch(hubspotSalesToChannelSql(), /'smoke shop'/);
  });

  it("counts HubSpot Direct plus through, not sales TO", () => {
    const sql = hubspotRetailerPaidSql("o");
    assert.match(sql, /source = 'hubspot'/);
    assert.match(sql, /direction = 'direct'/);
    assert.match(sql, /direction = 'through'/);
    assert.match(sql, /revenue, 0\) <> 0/);
    assert.doesNotMatch(sql, /direction = 'to'/);
  });
});
