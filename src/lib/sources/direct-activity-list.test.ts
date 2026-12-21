import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { directActivityStatement } from "@/lib/sources/direct-activity-list";

describe("direct activity list", () => {
  it("groups locations by store and accounts by the parent rollup", () => {
    const locations = directActivityStatement("org", "nationwide", "2026-12-10", "locations", 30);
    assert.match(locations.text, /GROUP BY o\.account_id/);
    assert.doesNotMatch(locations.text, /account_roots/);
    assert.doesNotMatch(locations.text, /LIMIT/);
    assert.equal(locations.params[0], "org");
    assert.equal(locations.params[1], "2026-11-10");

    const accounts = directActivityStatement("org", "california", "2026-12-10", "accounts", 60);
    assert.match(accounts.text, /GROUP BY CASE/);
    assert.match(accounts.text, /FROM account_roots\) ->> a\.id/);
    assert.match(accounts.text, /COUNT\(DISTINCT a\.id\)/);
    assert.doesNotMatch(accounts.text, /LIMIT/);
    assert.equal(accounts.params[1], "2026-10-11");
    assert.equal(accounts.params.includes("CA"), true);
    assert.match(accounts.text, /kehe/);
  });
});
