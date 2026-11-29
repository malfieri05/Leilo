import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDsdMapPartners } from "@/lib/dsd-territory-map";

describe("DSD map partners", () => {
  it("pins a cash-and-carry company that has no territory", () => {
    const partners = buildDsdMapPartners([
      {
        name: "Corner Cash",
        industry_type: "Smoke Shop Cash and Carry/Distributor",
        address: "10 Main, Austin, TX 78701",
        region: "TX",
        distributor_territory: "",
      },
    ]);
    const pin = partners.find((partner) => partner.name === "Corner Cash");
    assert.ok(pin);
    assert.equal(pin?.pinKind, "local");
    assert.equal(pin?.states.length, 0);
    assert.equal(pin?.approximate, true);
  });

  it("leaves Mainline Distributor off the map", () => {
    const partners = buildDsdMapPartners([
      {
        name: "National Mainline",
        industry_type: "Mainline Distributor",
        distributor_territory: "TX",
      },
    ]);
    assert.equal(
      partners.some((partner) => partner.name === "National Mainline"),
      false,
    );
  });
});
