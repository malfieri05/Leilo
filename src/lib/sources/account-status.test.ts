import assert from "node:assert/strict";
import test from "node:test";
import { statusFromLastShip } from "@/lib/sources/account-status";

test("statusFromLastShip uses 90 and 150 day windows", () => {
  const today = "2026-06-01";
  assert.equal(statusFromLastShip("2026-05-15", today), "active");
  assert.equal(statusFromLastShip("2026-02-01", today), "at-risk");
  assert.equal(statusFromLastShip("2025-12-01", today), "past");
  assert.equal(statusFromLastShip(null, today), null);
});