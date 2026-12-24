import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  readHiddenCustomerTypes,
  toggleHidden,
  writeHiddenCustomerTypes,
} from "@/lib/charts/customer-type-legend";

describe("customer type legend choices", () => {
  it("hides Lifetime locations when nothing is stored", () => {
    assert.deepEqual([...readHiddenCustomerTypes(null)], ["lifetime"]);
  });

  it("falls back to the default when storage is unreadable", () => {
    assert.deepEqual([...readHiddenCustomerTypes("{oops")], ["lifetime"]);
    assert.deepEqual([...readHiddenCustomerTypes('{"a":1}')], ["lifetime"]);
    assert.deepEqual([...readHiddenCustomerTypes("[1,2]")], ["lifetime"]);
  });

  it("keeps a person's choices, including showing Lifetime", () => {
    const shown = toggleHidden(readHiddenCustomerTypes(null), "lifetime");
    assert.equal(shown.has("lifetime"), false);
    const stored = writeHiddenCustomerTypes(toggleHidden(shown, "past"));
    assert.equal(stored, '["past"]');
    assert.deepEqual([...readHiddenCustomerTypes(stored)], ["past"]);
    assert.deepEqual([...readHiddenCustomerTypes("[]")], []);
  });
});
