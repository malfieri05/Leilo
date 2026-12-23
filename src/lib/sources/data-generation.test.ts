import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildOverdue, MAX_BUILD_MS, refreshTarget, shouldPublish, type GenerationState } from "@/lib/data-generation-model";

const now = Date.parse("2026-12-23T18:00:00Z");
const published: GenerationState = { published: 7, publishedAt: "2026-12-23T17:00:00Z", building: null, buildingSince: null };
const building = (minutesAgo: number): GenerationState => ({
  ...published,
  building: 8,
  buildingSince: new Date(now - minutesAgo * 60_000).toISOString(),
});

describe("data versions", () => {
  it("loads the version a sync started, or the published one when none is loading", () => {
    assert.equal(refreshTarget(published), 7);
    assert.equal(refreshTarget(building(1)), 8);
  });

  it("publishes a loading version only once every view loaded", () => {
    assert.equal(shouldPublish(building(1), true, now), true);
    assert.equal(shouldPublish(building(1), false, now), false);
  });

  it("never publishes when nothing is loading", () => {
    assert.equal(shouldPublish(published, true, now), false);
    assert.equal(buildOverdue(published, now), false);
  });

  it("publishes a version anyway once it has loaded for too long", () => {
    const limit = MAX_BUILD_MS / 60_000;
    assert.equal(buildOverdue(building(limit - 1), now), false);
    assert.equal(buildOverdue(building(limit + 1), now), true);
    assert.equal(shouldPublish(building(limit + 1), false, now), true);
  });

  it("treats a loading version with no readable start time as overdue", () => {
    assert.equal(buildOverdue({ ...published, building: 8, buildingSince: null }, now), true);
  });
});
