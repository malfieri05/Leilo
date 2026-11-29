import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { partnerCommerce } from "@/lib/sources/dsd-partner-stats";

describe("DSD partner stats", () => {
  it("matches a HubSpot name onto the order partner slug", () => {
    const stats = partnerCommerce(
      { slug: "elite-brands", name: "Elite Brands" },
      [{ key: "elite-brands", ytdRevenue: 1200, skuCount: 4, activeAccounts: 3 }],
    );
    assert.equal(stats.ytdRevenue, 1200);
    assert.equal(stats.skuCount, 4);
    assert.equal(stats.activeAccounts, 3);
  });

  it("returns zeros when the partner has no through orders", () => {
    const stats = partnerCommerce({ slug: null, name: "Corner Cash" }, []);
    assert.deepEqual(stats, { ytdRevenue: 0, skuCount: 0, activeAccounts: 0 });
  });
});