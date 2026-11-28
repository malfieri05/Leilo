import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { doorOrderedWithin, filterByOrderActivity, lastShipForDoor } from "@/lib/door-order-activity";

describe("door order activity", () => {
  it("matches account last ship by normalized store name", () => {
    const index = {
      byName: new Map([["sprouts farmers market", { accountId: "a1", lastShip: "2026-10-01" }]]),
      byAddress: new Map(),
    };
    assert.equal(
      lastShipForDoor({ name: "Sprouts Farmers Market #205", address: "1 Main St" }, index),
      "2026-10-01",
    );
  });

  it("filters doors within 90 and 150 day windows", () => {
    const today = "2026-11-28";
    const locations = [
      { id: "a", name: "Fresh", address: "", city: "", region: "CA", lat: 0, lng: 0, lastShip: "2026-11-01" },
      { id: "b", name: "Quiet", address: "", city: "", region: "CA", lat: 0, lng: 0, lastShip: "2026-08-15" },
      { id: "c", name: "Old", address: "", city: "", region: "CA", lat: 0, lng: 0, lastShip: "2025-01-01" },
    ];
    const in90 = filterByOrderActivity(locations, "90", today);
    assert.deepEqual(in90.map((row) => row.id), ["a"]);
    const in150 = filterByOrderActivity(locations, "150", today);
    assert.deepEqual(in150.map((row) => row.id), ["a", "b"]);
    assert.equal(doorOrderedWithin("2026-09-01", today, 90), true);
    assert.equal(doorOrderedWithin("2026-08-01", today, 90), false);
  });
});