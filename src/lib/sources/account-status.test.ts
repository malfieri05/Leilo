import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyTrackedType,
  customerCountDelta,
  customerCountTone,
  customerTypeLabel,
  customerTypeTone,
  healthMetricInfo,
  isTrackedCustomerType,
  mergeHealthTypes,
} from "@/lib/sources/account-status";
import { addDays } from "@/lib/sources/sales-overview-model";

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

test("classifyTrackedType follows HubSpot recency and order-count rules", () => {
  const asOf = "2026-12-07";
  assert.equal(classifyTrackedType(0, "2026-12-01", asOf), null);
  assert.equal(classifyTrackedType(2, null, asOf), null);
  assert.equal(classifyTrackedType(2, addDays(asOf, -9), asOf), "New Customer");
  assert.equal(classifyTrackedType(3, addDays(asOf, -9), asOf), "Mature Customer");
  assert.equal(classifyTrackedType(15, addDays(asOf, -9), asOf), "Mature Customer");
  assert.equal(classifyTrackedType(16, addDays(asOf, -9), asOf), "Key Customer");
  assert.equal(classifyTrackedType(16, addDays(asOf, -119), asOf), "Key Customer");
  assert.equal(classifyTrackedType(20, addDays(asOf, -120), asOf), "At Risk Customer");
  assert.equal(classifyTrackedType(20, addDays(asOf, -179), asOf), "At Risk Customer");
  assert.equal(classifyTrackedType(20, addDays(asOf, -180), asOf), null);
});

test("mergeHealthTypes pins tracked types and keeps other stored labels", () => {
  const rows = mergeHealthTypes(
    [
      { type: "CUSTOMER", count: 9 },
      { type: "Past Customer", count: 4 },
      { type: "Key Customer", count: 2 },
    ],
    [
      { type: "Key Customer", count: 5 },
      { type: "Mature Customer", count: 7 },
    ],
    [{ type: "Key Customer", count: 3 }],
  );
  assert.deepEqual(
    rows.map((row) => [row.type, row.count, row.priorCount]),
    [
      ["Key Customer", 5, 3],
      ["Mature Customer", 7, 0],
      ["New Customer", 0, 0],
      ["At Risk Customer", 0, 0],
      ["Past Customer", 4, null],
    ],
  );
  assert.equal(isTrackedCustomerType("CUSTOMER"), true);
  assert.equal(isTrackedCustomerType("Past Customer"), false);
  assert.equal(mergeHealthTypes([], [{ type: "New Customer", count: 2 }], null)[1]?.priorCount, null);
});

test("healthMetricInfo covers total, tracked types, and stored Type", () => {
  assert.match(healthMetricInfo("Total customers"), /Key, Mature, New, and At Risk/);
  assert.match(healthMetricInfo("Key Customer"), /16 or more/);
  assert.match(healthMetricInfo("PARTNER"), /Partner/);
});

test("customerCountDelta names the prior-year count", () => {
  assert.equal(customerCountDelta(10, null), "Locations");
  assert.equal(customerCountDelta(10, 0), "No locations last year");
  assert.equal(customerCountDelta(12, 10), "+20% vs last year (10)");
  assert.equal(customerCountDelta(8, 10), "-20% vs last year (10)");
  assert.equal(customerCountTone(12, 10), "up");
  assert.equal(customerCountTone(12, 10, true), "down");
  assert.equal(customerCountTone(8, 10, true), "up");
});
