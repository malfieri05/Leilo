import assert from "node:assert/strict";
import test from "node:test";
import { doorOrderedWithin, filterByOrderActivity } from "@/lib/door-order-activity";
import type { StoreLocation } from "@/lib/store-location-types";

const door = (lastShip: string | null): StoreLocation => ({
  id: "1",
  name: "Test",
  address: "",
  city: "",
  region: "TX",
  lat: 0,
  lng: 0,
  lastShip,
});

test("doorOrderedWithin respects inclusive window", () => {
  const today = "2026-11-30";
  assert.equal(doorOrderedWithin("2026-06-05", today, 180), true);
  assert.equal(doorOrderedWithin("2026-05-01", today, 180), false);
});

test("filterByOrderActivity includes 180-day window", () => {
  const today = "2026-11-30";
  const rows = [door("2026-08-01"), door("2025-01-01")];
  const filtered = filterByOrderActivity(rows, "180", today, 180);
  assert.equal(filtered.length, 1);
});