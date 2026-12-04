import assert from "node:assert/strict";
import test from "node:test";
import { customerTypeLabel, customerTypeTone } from "@/lib/sources/account-status";

test("customerTypeLabel uses the HubSpot Type label", () => {
  assert.equal(customerTypeLabel("PROSPECT"), "Prospect");
  assert.equal(customerTypeLabel("CUSTOMER"), "Mature Customer");
  assert.equal(customerTypeLabel("OTHER"), "Other");
  assert.equal(customerTypeLabel("PARTNER"), "Partner");
  assert.equal(customerTypeLabel("Past Customer"), "Past Customer");
  assert.equal(customerTypeLabel("Key Customer"), "Key Customer");
  assert.equal(customerTypeLabel("Prospect Distributor"), "Prospect – Distributor");
  assert.equal(customerTypeLabel(""), "No type");
});

test("customerTypeTone groups HubSpot Type for the badge", () => {
  assert.equal(customerTypeTone("Key Customer"), "current");
  assert.equal(customerTypeTone("New Customer"), "current");
  assert.equal(customerTypeTone("CUSTOMER"), "current");
  assert.equal(customerTypeTone(" mature customer "), "current");
  assert.equal(customerTypeTone("At Risk Customer"), "at-risk");
  assert.equal(customerTypeTone("Past Customer"), "past");
  assert.equal(customerTypeTone("Past Distributor"), "past");
  assert.equal(customerTypeTone("Prospect"), "prospect");
  assert.equal(customerTypeTone("Prospect – Distributor"), "prospect");
  assert.equal(customerTypeTone("Vendor"), "other");
  assert.equal(customerTypeTone(""), "other");
});
