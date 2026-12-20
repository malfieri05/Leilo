import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { salesToPartnerIdentity } from "@/lib/sources/dsd-sales-to";

describe("salesToPartnerIdentity", () => {
  it("maps a known partner alias to the filter slug", () => {
    assert.deepEqual(salesToPartnerIdentity("LAD"), { id: "lad", label: "LAD" });
    assert.deepEqual(salesToPartnerIdentity("Gold Coast Distribution"), {
      id: "gold-coast",
      label: "Gold Coast",
    });
  });

  it("maps a longer HubSpot company name onto the partner slug", () => {
    assert.equal(salesToPartnerIdentity("Los Angeles Distributing").id, "lad");
  });

  it("keeps an unmatched company as its own series", () => {
    assert.deepEqual(salesToPartnerIdentity("Acme Beverage"), {
      id: "acme-beverage",
      label: "Acme Beverage",
    });
  });
});
