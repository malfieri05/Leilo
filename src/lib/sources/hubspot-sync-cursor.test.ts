import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applySliceResult,
  hubspotSyncMessage,
  initialHubSpotSyncState,
  modifiedSinceFilter,
  searchFiltersForState,
} from "@/lib/sources/hubspot-sync-cursor";

describe("HubSpot sync cursor", () => {
  it("adds a last-modified filter only while incremental", () => {
    const backfill = initialHubSpotSyncState();
    assert.equal(modifiedSinceFilter(backfill), null);
    const incremental = { ...backfill, mode: "incremental" as const, watermark: "2026-12-03T15:00:00.000Z" };
    const filter = modifiedSinceFilter(incremental);
    assert.equal(filter?.operator, "GTE");
    assert.equal(filter?.value, String(Date.parse("2026-12-03T15:00:00.000Z")));
    const filters = searchFiltersForState({ ...incremental, stream: "orders_k" });
    assert.equal(filters.some((item) => item.propertyName === "hs_order_name" && item.value === "#K-"), true);
    assert.equal(filters.some((item) => item.propertyName === "hs_lastmodifieddate"), true);
    const reprally = searchFiltersForState({ ...incremental, stream: "orders_reprally" });
    assert.equal(reprally.some((item) => item.propertyName === "hs_tags" && item.value === "RepRally"), true);
    const faire = searchFiltersForState({ ...incremental, stream: "orders_faire" });
    assert.equal(faire.some((item) => item.propertyName === "hs_tags" && item.value === "Faire"), true);
  });

  it("keeps the cursor when a slice stops early and continues", () => {
    const next = applySliceResult(initialHubSpotSyncState(), { exhausted: false, lastObjectId: "61047" });
    assert.equal(next.continueSync, true);
    assert.equal(next.state.stream, "companies");
    assert.equal(next.state.lastObjectId, "61047");
    assert.match(hubspotSyncMessage(next.state, true), /cursor 61047/);
  });

  it("walks #U- then the UNFI store, then finishes the cycle", () => {
    const prefix = applySliceResult(
      { mode: "backfill", stream: "orders_u", lastObjectId: "42", watermark: null },
      { exhausted: true, lastObjectId: "42" },
    );
    assert.equal(prefix.continueSync, true);
    assert.equal(prefix.state.lastObjectId, "unfi:0");
    const afterUnfi = applySliceResult(
      { mode: "backfill", stream: "orders_u", lastObjectId: "unfi:9", watermark: null },
      { exhausted: true, lastObjectId: "unfi:9" },
    );
    assert.equal(afterUnfi.state.stream, "orders_reprally");
    const done = applySliceResult(
      { ...prefix.state, stream: "contacts" },
      { exhausted: true, lastObjectId: "9" },
      new Date("2026-12-03T16:00:00.000Z"),
    );
    assert.equal(done.continueSync, false);
    assert.equal(done.state.mode, "incremental");
    assert.equal(done.state.stream, "companies");
    assert.equal(done.state.lastObjectId, "0");
    assert.equal(done.state.watermark, "2026-12-03T15:50:00.000Z");
    assert.match(hubspotSyncMessage(done.state, false), /incremental OK through 2026-12-03 15:50Z/);
  });
});
