import assert from "node:assert/strict";
import { test } from "node:test";
import { failedRun, syncAge, syncLevel } from "./sync-status";

const now = Date.parse("2026-12-21T14:00:00Z");
const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
const level = (hours: number, failed: string | null = null) => syncLevel({ hubspotAt: ago(hours), hubspotFailedAt: failed }, now);

test("the badge turns amber after 8 hours and red after 24", () => {
  assert.equal(level(0), "fresh");
  assert.equal(level(8), "fresh");
  assert.equal(level(8.01), "late");
  assert.equal(level(24), "late");
  assert.equal(level(24.01), "stale");
});

test("a failed last sync or no sync at all is red", () => {
  assert.equal(level(1, ago(0.5)), "stale");
  assert.equal(syncLevel({ hubspotAt: null, hubspotFailedAt: null }, now), "stale");
  assert.equal(syncLevel({ hubspotAt: "not a date", hubspotFailedAt: null }, now), "stale");
});

test("only the newest run counts as a failure, including one that was cut off", () => {
  const run = (status: string, hours: number, message: string | null = null) => ({ status, startedAt: ago(hours), finishedAt: null, message });
  assert.equal(failedRun(null, now), null);
  assert.equal(failedRun(run("ok", 1), now), null);
  assert.equal(failedRun(run("running", 0.1), now), null);
  assert.deepEqual(failedRun(run("running", 1), now), { at: ago(1), message: "It started but never finished." });
  assert.deepEqual(failedRun(run("error", 1, "HubSpot said no"), now), { at: ago(1), message: "HubSpot said no" });
});

test("ages round down, so the text never runs ahead of the color", () => {
  assert.equal(syncAge(null, now), "never");
  assert.equal(syncAge(ago(0), now), "just now");
  assert.equal(syncAge(ago(0.5), now), "30 min ago");
  assert.equal(syncAge(ago(8.9), now), "8 hr ago");
  assert.equal(syncAge(ago(50), now), "2 days ago");
  assert.equal(syncAge(ago(8.9), now, true), "8h");
});
