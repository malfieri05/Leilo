import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { enumerateBuckets, monthAsOfDates } from "@/lib/sources/sales-overview-trends";
import { hubspotOverviewChannelSql } from "@/lib/sources/hubspot-sales-segment";

describe("sales overview trends", () => {
  it("keeps HubSpot overview charts on invoice direction", () => {
    assert.match(hubspotOverviewChannelSql("all"), /source = 'hubspot'/);
    assert.match(hubspotOverviewChannelSql("all"), /ordering_method = 'Direct'/);
    assert.match(hubspotOverviewChannelSql("all"), /direction = 'to'/);
    assert.match(hubspotOverviewChannelSql("kehe"), /ordering_method = 'KEHE'/);
    assert.doesNotMatch(hubspotOverviewChannelSql("direct"), /UNFI/);
  });

  it("clips each month to its end or the period end", () => {
    assert.deepEqual(monthAsOfDates("2026-01-01", "2026-03-18"), ["2026-01-31", "2026-02-28", "2026-03-18"]);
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

  it("lists each day for a daily range", () => {
    assert.deepEqual(enumerateBuckets("2026-12-01", "2026-12-04", "day"), [
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });
});
