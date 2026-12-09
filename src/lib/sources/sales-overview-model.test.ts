import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { salesHref, salesRollupRedirect } from "@/lib/sales-channel";
import {
  addDays,
  assignTiers,
  cityFromAccountAddress,
  formatShortSpan,
  headerPeriodLabel,
  parseSalesQuery,
  productFamily,
  regionStates,
  resolvePeriod,
  shiftYears,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";

const baseQuery: SalesQuery = {
  channel: "all",
  region: "nationwide",
  range: "ytd",
  from: null,
  to: null,
  segment: "industry",
  segmentValue: "",
  cohort: null,
  tier: null,
  partner: null,
};

describe("salesHref", () => {
  it("keeps the all-methods rollup on /sales without a channel query", () => {
    assert.equal(salesHref({ ...baseQuery, region: "california" }), "/sales?region=california");
  });

  it("encodes a channel in the path and keeps the other filters", () => {
    assert.equal(
      salesHref(baseQuery, { channel: "kehe", region: "southeast" }),
      "/sales/kehe?region=southeast",
    );
    assert.equal(salesHref({ ...baseQuery, channel: "dsd", partner: "acme" }), "/sales/dsd?partner=acme");
  });

  it("sends legacy /sales?channel= bookmarks to the channel path", () => {
    assert.equal(
      salesRollupRedirect({ channel: "direct", region: "california" }),
      "/sales/direct?region=california",
    );
    assert.equal(salesRollupRedirect({ region: "california" }), null);
  });
});

describe("resolvePeriod", () => {
  it("uses year to date through today, compared with the same dates last year", () => {
    const { period } = parseSalesQuery({}, new Date("2026-11-21T20:00:00Z"));
    assert.equal(period.key, "ytd");
    assert.equal(period.from, "2026-01-01");
    assert.equal(period.to, "2026-11-21");
    assert.equal(period.compareFrom, "2025-01-01");
    assert.equal(period.compareTo, "2025-11-21");
  });

  it("uses the calendar month for month to date", () => {
    const period = resolvePeriod(
      { channel: "all", region: "nationwide", range: "mtd", from: null, to: null, segment: "industry", segmentValue: "", cohort: null, tier: null, partner: null },
      "2026-11-21",
    );
    assert.equal(period.from, "2026-11-01");
    assert.equal(period.to, "2026-11-21");
    assert.equal(period.compareFrom, "2025-11-01");
    assert.equal(period.compareTo, "2025-11-21");
  });

  it("clamps a leap day when shifting back a year", () => {
    assert.equal(shiftYears("2024-02-29", -1), "2023-02-28");
    const period = resolvePeriod(
      { channel: "all", region: "nationwide", range: "ytd", from: null, to: null, segment: "industry", segmentValue: "", cohort: null, tier: null, partner: null },
      "2024-02-29",
    );
    assert.equal(period.compareTo, "2023-02-28");
  });

  it("drops the comparison for all time and swaps an inverted custom range", () => {
    const all = resolvePeriod(
      { channel: "all", region: "nationwide", range: "all", from: null, to: null, segment: "industry", segmentValue: "", cohort: null, tier: null, partner: null },
      "2026-11-21",
    );
    assert.equal(all.from, null);
    assert.equal(all.compareFrom, null);

    const custom = resolvePeriod(
      {
        channel: "all",
        region: "nationwide",
        range: "custom",
        from: "2026-06-01",
        to: "2026-03-01",
        segment: "industry",
        segmentValue: "",
        cohort: null,
        tier: null,
        partner: null,
      },
      "2026-11-21",
    );
    assert.equal(custom.from, "2026-03-01");
    assert.equal(custom.to, "2026-06-01");
    assert.equal(custom.compareFrom, "2025-03-01");
    assert.equal(custom.compareTo, "2025-06-01");
  });

  it("writes header dates as month/day/year", () => {
    const { period } = parseSalesQuery({}, new Date("2026-12-09T16:00:00Z"));
    assert.equal(formatShortSpan(period.compareFrom!, period.compareTo!), "1/1/25 to 12/9/25");
    assert.equal(headerPeriodLabel(period), "Year to date");
  });

  it("falls back to year to date when a custom range is incomplete", () => {
    const { query, period } = parseSalesQuery({ range: "custom", from: "2026-01-01" }, new Date("2026-11-21T20:00:00Z"));
    assert.equal(query.range, "ytd");
    assert.equal(period.from, "2026-01-01");
  });
});

describe("region and product family", () => {
  it("lists California and the Southeast, and leaves nationwide unfiltered", () => {
    assert.deepEqual(regionStates("california"), ["CA"]);
    assert.deepEqual(regionStates("southeast"), ["FL", "GA", "SC", "NC", "MS", "TN", "AL"]);
    assert.equal(regionStates("nationwide"), null);
  });

  it("maps line text onto the four families and leaves stick packs unmapped", () => {
    assert.equal(productFamily("FG-12-RH", "Raspberry Hibiscus"), "RTDs/Cans");
    assert.equal(productFamily("FG-72-RH", "Raspberry Hibiscus (72-Pack)"), "RTDs/Cans");
    assert.equal(productFamily("FG-04-LLCP", "Single Carton (4-Pack)"), "RTDs/Cans");
    assert.equal(productFamily(null, "12 oz tonic"), "RTDs/Cans");
    assert.equal(productFamily("KV-FLAKE", "Kava Flakes"), "Kava Flakes");
    assert.equal(productFamily(null, "Kava extract powder"), "Kava Powders");
    assert.equal(productFamily(null, "Noble Kava Extract"), "Kava Extract");
    assert.equal(productFamily("FG-10-LEMON-STICK", "Lemon Lime stick"), "Kava Powders");
    assert.equal(productFamily("FG-48-RLX-2OZ", "Kava Relax Shot (48 Bottles)"), "Unmapped");
    assert.equal(productFamily(null, null), "Unmapped");
  });

  it("counts a 90 day window back from today", () => {
    assert.equal(addDays("2026-11-21", -90), "2026-08-23");
  });
});

describe("cityFromAccountAddress", () => {
  it("reads the city from a comma-separated address", () => {
    assert.equal(cityFromAccountAddress("123 Main St, Austin, TX 78701"), "Austin");
  });
});

describe("assignTiers", () => {
  it("splits the ranked list by account count, not by dollar share", () => {
    const accounts = Array.from({ length: 20 }, (_, index) => ({
      id: String(index + 1),
      name: `Account ${String(index + 1).padStart(2, "0")}`,
      revenue: index === 0 ? 80 : 1,
      revenue12m: 5,
      revenue90d: 5,
      skuCount90: 1,
      city: "Austin",
      state: "TX",
    }));
    const bands = assignTiers(accounts);
    assert.deepEqual(
      bands.map((band) => band.accounts.length),
      [1, 1, 3, 5, 10],
    );
    assert.equal(bands[0].accounts[0].name, "Account 01");
    assert.equal(bands[4].label, "The other half");
    assert.ok(bands[0].share > 0.5);
  });

  it("still ranks the largest account first", () => {
    const bands = assignTiers([
      { id: "a", name: "Big", revenue: 80, revenue12m: 80, revenue90d: 40, skuCount90: 3, city: "LA", state: "CA" },
      { id: "b", name: "Small", revenue: 20, revenue12m: 20, revenue90d: 10, skuCount90: 1, city: "Miami", state: "FL" },
    ]);
    assert.equal(bands[0].accounts[0].name, "Big");
    assert.equal(bands[4].accounts[0].name, "Small");
    assert.equal(bands[1].accounts.length, 0);
  });
});
