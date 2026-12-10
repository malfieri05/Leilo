import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { channelSkuStatement } from "@/lib/sources/channel-sku-list";

describe("channel sku list", () => {
  it("lists each distinct shipped SKU in the card's channel scope", () => {
    const kehe = channelSkuStatement("org", "KEHE", "nationwide", "2026-01-01", "2026-12-10", null);
    assert.match(kehe.text, /ordering_method = 'KEHE'/);
    assert.match(kehe.text, /GROUP BY l\.sku/);
    assert.match(kehe.text, /btrim\(l\.sku\) <> ''/);
    assert.doesNotMatch(kehe.text, /LIMIT/);
    assert.equal(kehe.params.includes("2026-01-01"), true);

    const dsd = channelSkuStatement("org", "DSD", "california", "2026-01-01", "2026-06-01", "Acme");
    assert.match(dsd.text, /ordering_method = 'DSD'/);
    assert.match(dsd.text, /o\.partner = \$/);
    assert.equal(dsd.params.includes("CA"), true);
    assert.equal(dsd.params.includes("Acme"), true);
  });
});
