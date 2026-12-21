import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { entityHref, rollupHref } from "@/lib/directory/links";

const ID = "f3720ece-d5ca-4277-86d3-b19d86978d0e";

describe("directory links", () => {
  it("opens the account page for an account rollup key, and nothing for a chain name", () => {
    assert.equal(rollupHref(`id:${ID}`), `/accounts/${ID}`);
    assert.equal(rollupHref("chain:earth fare"), null);
    assert.equal(rollupHref("id:not-a-uuid"), null);
  });

  it("opens a location by company id, or its account at account level", () => {
    assert.equal(entityHref(ID), `/locations/${ID}`);
    assert.equal(entityHref(ID, "account"), `/accounts/${ID}`);
    assert.equal(entityHref(`id:${ID}`, "location"), `/accounts/${ID}`);
    assert.equal(entityHref("Earth Fare"), null);
    assert.equal(entityHref(null), null);
  });
});
