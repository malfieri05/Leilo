import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { channelAccountStatement } from "@/lib/sources/channel-account-list";

describe("channel account list", () => {
  it("groups parent accounts with the same channel scope as the card", () => {
    const kehe = channelAccountStatement("org", "KEHE", "nationwide", "2026-01-01", "2026-12-10", null);
    assert.match(kehe.text, /ordering_method = 'KEHE'/);
    assert.match(kehe.text, /GROUP BY CASE/);
    assert.match(kehe.text, /^WITH account_roots[\s\S]*FROM account_roots\) ->> a\.id/);
    assert.match(kehe.text, /COUNT\(DISTINCT a\.id\)/);
    assert.doesNotMatch(kehe.text, /LIMIT/);
    assert.equal(kehe.params[0], "org");
    assert.equal(kehe.params.includes("2026-01-01"), true);
    assert.equal(kehe.params.includes("2026-12-10"), true);

    const dsd = channelAccountStatement("org", "DSD", "california", "2026-01-01", "2026-06-01", "Acme");
    assert.match(dsd.text, /ordering_method = 'DSD'/);
    assert.match(dsd.text, /o\.partner = \$/);
    assert.equal(dsd.params.includes("CA"), true);
    assert.equal(dsd.params.includes("Acme"), true);
    assert.doesNotMatch(dsd.text, /LIMIT/);
  });
});
