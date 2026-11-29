import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { enumerateBuckets, shopifyMethodPredicate } from "@/lib/sources/sales-overview-trends";

describe("sales overview trends", () => {
  it("keeps Shopify method charts on invoice direction", () => {
    assert.match(shopifyMethodPredicate("all"), /ordering_method = 'Direct'/);
    assert.match(shopifyMethodPredicate("all"), /direction = 'to'/);
    assert.match(shopifyMethodPredicate("kehe"), /ordering_method = 'KEHE'/);
    assert.doesNotMatch(shopifyMethodPredicate("direct"), /UNFI/);
  });

  it("lists month starts across the selected range", () => {
    assert.deepEqual(enumerateBuckets("2026-01-15", "2026-03-02", "month"), [
      "2026-01-01",
      "2026-02-01",
      "2026-03-01",
    ]);
  });

  it("lists Mondays for a weekly range", () => {
    assert.deepEqual(enumerateBuckets("2026-03-04", "2026-03-18", "week"), [
      "2026-03-02",
      "2026-03-09",
      "2026-03-16",
    ]);
  });
});
