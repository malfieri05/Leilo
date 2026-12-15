import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldRefreshSalesReports } from "@/lib/sources/sales-reports-refresh";

describe("sales report cache refresh", () => {
  it("refreshes after a partial write and skips a total failure", () => {
    assert.equal(shouldRefreshSalesReports({ ok: false, wrote: true }), true);
    assert.equal(shouldRefreshSalesReports({ ok: false }), false);
  });
});
