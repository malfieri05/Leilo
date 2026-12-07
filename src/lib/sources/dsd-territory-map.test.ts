import assert from "node:assert/strict";
import { describe, it } from "node:test";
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

  it("pins a nationwide distributor on the company instead of the first state", () => {
    const partners = buildDsdMapPartners([
      row({ distributor_territory: "Nationwide (U.S.)", region: "FL", address: "1 Main, Elkton, FL 32033" }),
    ]);
    assert.ok(partners[0]?.states.includes("FL"));
    assert.ok((partners[0]?.lat ?? 0) < 45);
  });

  it("pins a full state name on that state, not central Texas", () => {
    const partners = buildDsdMapPartners([
      row({
        name: "Speedy",
        distributor_territory: "",
        region: "Florida",
        address: "4675 nw 103rd, 33351, Florida",
      }),
    ]);
    assert.ok(Math.abs((partners[0]?.lng ?? 0) + 82.4) < 2);
    assert.ok(Math.abs((partners[0]?.lng ?? 0) + 99.4) > 5);
  });

  it("does not drop a company with no US state on Texas", () => {
    const partners = buildDsdMapPartners([
      row({ name: "Nowhere", distributor_territory: "", region: null, address: "" }),
    ]);
    assert.equal(partners[0]?.lat, null);
    assert.equal(partners[0]?.lng, null);
  });

  it("nudges two distributors in the same state apart", () => {
    const partners = buildDsdMapPartners([
      row({ name: "One", region: "Texas", address: "1 Main, Houston, Texas" }),
      row({ name: "Two", region: "Texas", address: "2 Main, Dallas, Texas" }),
    ]);
    assert.notEqual(partners[0]?.lat, partners[1]?.lat);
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
    assert.match(dsdPartnerPopupHtml(partners[0]!), /CA counties: Los Angeles, Orange/);
  });
});
