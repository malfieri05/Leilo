import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DSD_PARTNER_CONFIG, dsdPartnerForCompanyId, resolveDsdPartner } from "@/config/dsd-partners";

describe("DSD partner config", () => {
  it("resolves every configured label and source store to its own partner", () => {
    for (const entry of DSD_PARTNER_CONFIG) {
      assert.equal(resolveDsdPartner({ label: entry.label })?.companyId, entry.companyId);
      assert.equal(resolveDsdPartner({ sourceStore: entry.sourceStore })?.companyId, entry.companyId);
    }
  });

  it("has unique labels, slugs, company ids and stores", () => {
    for (const pick of [(e: (typeof DSD_PARTNER_CONFIG)[number]) => e.label, (e: (typeof DSD_PARTNER_CONFIG)[number]) => e.slug, (e: (typeof DSD_PARTNER_CONFIG)[number]) => e.companyId, (e: (typeof DSD_PARTNER_CONFIG)[number]) => e.sourceStore]) {
      const values = DSD_PARTNER_CONFIG.map(pick);
      assert.equal(new Set(values).size, values.length);
    }
  });

  it("uses the other field when one is blank", () => {
    assert.equal(resolveDsdPartner({ label: "", sourceStore: "DSD – LAD" })?.slug, "lad");
    assert.equal(resolveDsdPartner({ label: "LAD", sourceStore: null })?.slug, "lad");
    assert.equal(resolveDsdPartner({ label: "LAD", sourceStore: "DSD - Briggs Distributing" })?.slug, "lad");
  });

  it("sends SMNR to INFD and keeps SMNR's own record as its child", () => {
    assert.equal(resolveDsdPartner({ label: "SMNR" })?.companyId, "55864698726");
    assert.equal(dsdPartnerForCompanyId("33677962762")?.companyId, "55864698726");
  });

  it("maps Mission Sales/James Mullen from the order and from the company dropdown", () => {
    assert.equal(resolveDsdPartner({ label: "Mission Sales/James Mullen" })?.companyId, "51571394435");
    assert.equal(resolveDsdPartner({ companyValue: "James Mullen" })?.companyId, "51571394435");
  });

  it("never guesses from name text", () => {
    assert.equal(resolveDsdPartner({ label: "Mission Sales - James Mullen" }), null);
    assert.equal(resolveDsdPartner({ label: "Los Angeles Distributing" }), null);
    assert.equal(resolveDsdPartner({ label: "Mystery", sourceStore: "DSD – Nobody" }), null);
  });

  it("uses the company dropdown only when the order names no partner", () => {
    assert.equal(resolveDsdPartner({ label: "Mystery", companyValue: "LAD" }), null);
    assert.equal(resolveDsdPartner({ companyValue: "LAD" })?.slug, "lad");
  });
});
