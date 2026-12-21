import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { HUBSPOT_SYNC_HOURS_UTC } from "@/config/sync-schedule";
import { failedRun, lastScheduledSync, syncAge, syncLevel } from "./sync-status";

const now = Date.parse("2026-12-21T14:00:00Z");
const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
const level = (hours: number, failed: string | null = null) => syncLevel({ hubspotAt: ago(hours), hubspotFailedAt: failed }, now);

const at = (synced: string, clock: string) =>
  syncLevel({ hubspotAt: `2026-12-${synced}:00Z`, hubspotFailedAt: null }, Date.parse(`2026-12-${clock}:00Z`));

test("the schedule here matches vercel.json", () => {
  const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] };
  assert.equal(crons.find((cron) => cron.path === "/api/cron/hubspot")?.schedule, `0 ${HUBSPOT_SYNC_HOURS_UTC.join(",")} * * *`);
});

test("the badge stays blue through the 10-hour gap every night", () => {
  for (const clock of ["21T01:05", "21T06:00", "21T10:59", "21T11:00", "21T11:14"]) assert.equal(at("21T01:01", clock), "fresh", clock);
});

test("the badge turns amber 15 minutes after a missed sync, and blue again after the next one", () => {
  assert.equal(at("21T01:01", "21T11:15"), "late");
  assert.equal(at("21T11:01", "21T11:15"), "fresh");
  assert.equal(at("20T21:01", "21T01:20"), "late");
  assert.equal(at("21T17:02", "21T20:59"), "fresh");
});

test("the badge is red after 24 hours", () => {
  assert.equal(level(24), "late");
  assert.equal(level(24.01), "stale");
});

test("finds the last scheduled time across midnight", () => {
  assert.equal(lastScheduledSync(Date.parse("2026-12-21T00:30:00Z")), Date.parse("2026-12-20T21:00:00Z"));
  assert.equal(lastScheduledSync(Date.parse("2026-12-21T17:05:00Z"), 15), Date.parse("2026-12-21T11:00:00Z"));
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
