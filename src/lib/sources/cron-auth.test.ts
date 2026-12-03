import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { cronAuthorization } from "@/lib/sources/cron-auth";

describe("cron authorization", () => {
  const previous = process.env.CRON_SECRET;
  afterEach(() => {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  });

  it("rejects a missing or wrong bearer token", () => {
    delete process.env.CRON_SECRET;
    assert.equal(cronAuthorization(new Request("https://example.com/api/cron/hubspot")), "missing");
    process.env.CRON_SECRET = "long-cron-secret";
    const denied = new Request("https://example.com/api/cron/hubspot", {
      headers: { authorization: "Bearer other" },
    });
    assert.equal(cronAuthorization(denied), "denied");
    const allowed = new Request("https://example.com/api/cron/hubspot", {
      headers: { authorization: "Bearer long-cron-secret" },
    });
    assert.equal(cronAuthorization(allowed), "ok");
  });
});
