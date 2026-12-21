import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { censusMatch, hubspotAddressParts, hubspotPinQuery } from "@/lib/dsd/hubspot-pin";
import { buildDsdMapPartners, dsdPartnerPopupHtml } from "@/lib/dsd-territory-map";

function row(overrides: Record<string, unknown> = {}) {
  return {
    name: "Acme",
    industry_type: "Regional Distributor",
    customer_type: "Active Distributor",
    distributor_territory: "TX: statewide",
    region: "CA",
    address: "1 Main, Austin, TX 78701",
    ...overrides,
  };
}

describe("DSD map partners", () => {
  it("leaves Mainline Distributor off the map", () => {
    const partners = buildDsdMapPartners([row({ industry_type: "Mainline Distributor" })]);
    assert.equal(partners.length, 0);
  });

  it("includes Regional Distributor when Type is Active Distributor", () => {
    const partners = buildDsdMapPartners([row()]);
    assert.equal(partners.length, 1);
    assert.equal(partners[0]?.name, "Acme");
    assert.deepEqual(partners[0]?.states, ["TX"]);
    assert.equal(partners[0]?.counties.length, 0);
  });

  it("includes ACTIVE DISTRIBUTOR regardless of case", () => {
    const partners = buildDsdMapPartners([row({ customer_type: "ACTIVE DISTRIBUTOR" })]);
    assert.equal(partners.length, 1);
  });

  it("leaves the same industry off when Type is anything else", () => {
    const partners = buildDsdMapPartners([row({ customer_type: "Past Distributor" })]);
    assert.equal(partners.length, 0);
  });

  it("does not add a partner HubSpot did not return", () => {
    assert.equal(buildDsdMapPartners([]).length, 0);
  });

  it("does not park a street address on a state centroid", () => {
    const partners = buildDsdMapPartners([
      row({
        name: "Gold Coast",
        distributor_territory: "",
        region: "New York",
        address: "79-11 69th Drive, Brooklyn, New York",
        postal_code: "11379",
      }),
    ]);
    assert.equal(partners[0]?.lat, null);
    assert.equal(partners[0]?.lng, null);
    assert.equal(partners[0]?.approximate, true);
  });

  it("reuses a stored street geocode instead of a state centroid", () => {
    const query = hubspotPinQuery({
      address: "79-11 69th Drive, Brooklyn, New York",
      region: "New York",
      postalCode: "11379",
    });
    const partners = buildDsdMapPartners([
      row({
        name: "Gold Coast",
        distributor_territory: "",
        region: "New York",
        address: "79-11 69th Drive, Brooklyn, New York",
        postal_code: "11379",
        geocode_query: query,
        lat: 40.708461488812,
        lng: -73.873053330293,
      }),
    ]);
    assert.ok(Math.abs((partners[0]?.lat ?? 0) - 40.708) < 0.01);
    assert.ok(Math.abs((partners[0]?.lng ?? 0) + 73.873) < 0.01);
    assert.equal(partners[0]?.approximate, false);
  });

  it("does not drop a company with no US address onto Texas", () => {
    const partners = buildDsdMapPartners([
      row({ name: "Nowhere", distributor_territory: "", region: null, address: "" }),
    ]);
    assert.equal(partners[0]?.lat, null);
    assert.equal(partners[0]?.lng, null);
  });

  it("pins a matching company with no territory and shades nothing", () => {
    const partners = buildDsdMapPartners([
      row({
        name: "Corner Cash",
        industry_type: "Smoke Shop Cash and Carry/Distributor",
        distributor_territory: "",
        address: "10 Main, Austin, TX 78701",
        region: "TX",
      }),
    ]);
    const pin = partners[0];
    assert.equal(pin?.pinKind, "local");
    assert.equal(pin?.states.length, 0);
    assert.equal(pin?.counties.length, 0);
    assert.equal(pin?.metros.length, 0);
    assert.equal(pin?.approximate, true);
  });

  it("shades a cash-and-carry county list and does not paint the home state", () => {
    const partners = buildDsdMapPartners([
      row({
        name: "Corner Cash",
        industry_type: "Smoke Shop Cash and Carry/Distributor",
        distributor_territory: "CA counties: Los Angeles, Orange",
        region: "TX",
      }),
    ]);
    assert.deepEqual(partners[0]?.states, []);
    assert.deepEqual(
      partners[0]?.counties.map((county) => county.name),
      ["Los Angeles", "Orange"],
    );
    assert.doesNotMatch(dsdPartnerPopupHtml(partners[0]!), /CA counties: Los Angeles, Orange/);
    assert.doesNotMatch(dsdPartnerPopupHtml(partners[0]!), /1 Main/);
  });

  it("links the popup to the distributor page", () => {
    const [partner] = buildDsdMapPartners([row({ id: "11111111-2222-3333-4444-555555555555" })]);
    assert.match(dsdPartnerPopupHtml(partner!), new RegExp(`href="/distributors/${partner!.accountId}">View distributor</a>`));
    assert.doesNotMatch(dsdPartnerPopupHtml({ ...partner!, accountId: null }), /View distributor/);
  });

  it("builds a Census query from HubSpot street, city, state, and zip", () => {
    assert.equal(
      hubspotPinQuery({ address: "79-11 69th Drive, Brooklyn, New York", region: "New York", postalCode: "11379" }),
      "79-11 69th Drive, Brooklyn, New York 11379",
    );
    assert.equal(hubspotPinQuery({ address: null, region: "TX", postalCode: null }), null);
    const parts = hubspotAddressParts({
      address: "79-11 69th Drive, Brooklyn, New York",
      region: "New York",
      postalCode: "11379",
    });
    assert.equal(parts.street, "79-11 69th Drive");
    assert.equal(parts.city, "Brooklyn");
    assert.equal(parts.state, "NY");
    assert.equal(parts.zip, "11379");
    const hit = censusMatch({
      result: {
        addressMatches: [{ coordinates: { x: -73.873053330293, y: 40.708461488812 } }],
      },
    });
    assert.ok(hit);
    assert.ok(Math.abs(hit.lat - 40.708) < 0.01);
    assert.ok(Math.abs(hit.lng + 73.873) < 0.01);
  });

  it("shows sales to, sales through, locations served, and SKUs on the pin", () => {
    const partners = buildDsdMapPartners([row()]);
    partners[0]!.stats = {
      salesTo: 500,
      salesThrough: 1200,
      accountCount: 4,
      skus: ["FG-12-RH"],
      onboardingDate: "2024-02-01",
    };
    const html = dsdPartnerPopupHtml(partners[0]!);
    assert.match(html, /Industry type/);
    assert.match(html, /Regional Distributor/);
    assert.match(html, /Sales to/);
    assert.match(html, /\$500/);
    assert.match(html, /Sales through/);
    assert.match(html, /\$1,200/);
    assert.match(html, /Locations served \(all time\)/);
    assert.match(html, />4</);
    assert.match(html, /First order date/);
    assert.match(html, /Feb 1, 2024/);
    assert.match(html, /FG-12-RH/);
    assert.doesNotMatch(html, /1 Main/);
    assert.doesNotMatch(html, /Distributor territory/);
  });
});
