import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { previewText } from "@/lib/activity/hubspot-read";

const LONE_HALF = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe("previewText", () => {
  it("leaves short text unchanged", () => {
    assert.equal(previewText("<p>Hello 😀 there</p>", 50), "Hello 😀 there");
  });

  it("does not cut an emoji in half", () => {
    // The cut at max - 1 = 4 characters lands between the two halves of the emoji.
    const out = previewText("abc😀defgh", 5);
    assert.equal(out, "abc…");
    assert.equal(LONE_HALF.test(out), false);
    assert.doesNotThrow(() => JSON.parse(JSON.stringify({ body: out })));
  });

  it("keeps a whole emoji that fits before the cut", () => {
    assert.equal(previewText("ab😀cdefgh", 6), "ab😀c…");
  });

  it("gives text that never holds half an emoji, at every cut", () => {
    const text = "x😀y🎉z🚀".repeat(20);
    for (let max = 2; max < text.length; max += 1) {
      assert.equal(LONE_HALF.test(previewText(text, max)), false, `max ${max}`);
    }
  });
});
