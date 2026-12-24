import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { salesHref, salesRollupRedirect } from "@/lib/sales-channel";
import {
  addDays,
  assignTiers,
  BLANK_SEGMENT,
  cityFromAccountAddress,
  formatShortSpan,
  headerPeriodLabel,
  industryFilterOptions,
  matchesIndustryFilter,
  tierSummary,
  parseSalesQuery,
  productFamily,
  regionStates,
  resolvePeriod,
  shiftYears,
  type SalesQuery,
  type TierAccount,
} from "@/lib/sources/sales-overview-model";

const baseQuery: SalesQuery = {
  channel: "all",
  region: "nationwide",
  range: "ytd",
  from: null,
  to: null,
  year: null,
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
      { channel: "all", region: "nationwide", range: "mtd", from: null, to: null, year: null, segment: "industry", segmentValue: "", cohort: null, tier: null, partner: null },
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
      { channel: "all", region: "nationwide", range: "ytd", from: null, to: null, year: null, segment: "industry", segmentValue: "", cohort: null, tier: null, partner: null },
      "2024-02-29",
    );
    assert.equal(period.compareTo, "2023-02-28");
  });

  it("drops the comparison for all time and swaps an inverted custom range", () => {
    const all = resolvePeriod(
      { channel: "all", region: "nationwide", range: "all", from: null, to: null, year: null, segment: "industry", segmentValue: "", cohort: null, tier: null, partner: null },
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
        year: null,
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
    assert.equal(headerPeriodLabel(period), "YTD");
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
  it("takes the top 15% and top 30% of accounts by period revenue count", () => {
    const accounts = Array.from({ length: 20 }, (_, index) => ({
      id: String(index + 1),
      name: `Account ${String(index + 1).padStart(2, "0")}`,
      revenue: 20 - index,
      revenue12m: 5,
      revenue90d: 5,
      canPods90: 1, mixPods90: 0, extractPods90: 0, flakesPods90: 0, cansUnreported90: false,
      city: "Austin",
      state: "TX",
    }));
    const bands = assignTiers(accounts);
    assert.deepEqual(
      bands.map((band) => [band.id, band.label, band.accounts.length]),
      [
        ["top15", "Top 15%", 3],
        ["top30", "Top 30%", 6],
      ],
    );
    assert.equal(bands[0].accounts[0].name, "Account 01");
    assert.equal(bands[1].accounts[0].name, "Account 01");
    assert.ok(bands[0].accounts.every((row, index) => row.id === bands[1].accounts[index].id));
  });

  it("still ranks the largest account first", () => {
    const bands = assignTiers([
      { id: "a", name: "Big", revenue: 80, revenue12m: 80, revenue90d: 40, canPods90: 3, mixPods90: 0, extractPods90: 0, flakesPods90: 0, cansUnreported90: false, city: "LA", state: "CA" },
      { id: "b", name: "Small", revenue: 20, revenue12m: 20, revenue90d: 10, canPods90: 1, mixPods90: 0, extractPods90: 0, flakesPods90: 0, cansUnreported90: false, city: "Miami", state: "FL" },
    ]);
    assert.equal(bands[0].accounts[0].name, "Big");
    assert.equal(bands[0].accounts.length, 1);
    assert.equal(bands[1].accounts.length, 1);
  });

  it("drops zero-revenue accounts from the ranked pool", () => {
    const bands = assignTiers([
      { id: "a", name: "Live", revenue: 50, revenue12m: 50, revenue90d: 0, canPods90: 0, mixPods90: 0, extractPods90: 0, flakesPods90: 0, cansUnreported90: false, city: null, state: null },
      { id: "b", name: "Past", revenue: 0, revenue12m: 10, revenue90d: 0, canPods90: 0, mixPods90: 0, extractPods90: 0, flakesPods90: 0, cansUnreported90: false, city: null, state: null },
    ]);
    assert.equal(bands[0].accounts.length, 1);
    assert.equal(bands[0].accounts[0].name, "Live");
  });
});

describe("industry filters", () => {
  const sample: TierAccount[] = [
    {
      id: "1",
      name: "Kava Works",
      revenue: 100,
      revenue12m: 100,
      revenue90d: 50,
      canPods90: 2, mixPods90: 0, extractPods90: 0, flakesPods90: 0, cansUnreported90: false,
      city: null,
      state: null,
      industryType: "Kava Bars",
    },
    {
      id: "2",
      name: "Cafe One",
      revenue: 80,
      revenue12m: 80,
      revenue90d: 40,
      canPods90: 1, mixPods90: 0, extractPods90: 0, flakesPods90: 0, cansUnreported90: false,
      city: null,
      state: null,
      industryType: "Cafe",
    },
    {
      id: "3",
      name: "Blank Co",
      revenue: 40,
      revenue12m: 40,
      revenue90d: 10,
      canPods90: 1, mixPods90: 0, extractPods90: 0, flakesPods90: 0, cansUnreported90: false,
      city: null,
      state: null,
      industryType: null,
    },
  ];

  it("treats an empty selection as all industries", () => {
    assert.equal(matchesIndustryFilter(sample[0], []), true);
  });

  it("keeps accounts that match any selected industry", () => {
    const selected = ["Kava Bars", "Cafe"];
    assert.equal(matchesIndustryFilter(sample[0], selected), true);
    assert.equal(matchesIndustryFilter(sample[1], selected), true);
    assert.equal(matchesIndustryFilter(sample[2], selected), false);
  });

  it("matches blank industry via the blank sentinel", () => {
    assert.equal(matchesIndustryFilter(sample[2], [BLANK_SEGMENT]), true);
  });

  it("lists unique industry options including blank", () => {
    assert.deepEqual(industryFilterOptions(sample), ["Cafe", "Kava Bars", BLANK_SEGMENT]);
  });
});

describe("tierSummary", () => {
  it("gives the same headings and industry filter as the full rows", () => {
    const row = (id: string, revenue: number, industryType: string | null) => ({
      id, name: id, revenue, revenue12m: 0, revenue90d: 0, canPods90: 0, mixPods90: 0, extractPods90: 0, flakesPods90: 0,
      cansUnreported90: false, city: null, state: null, industryType,
    });
    const accounts = Array.from({ length: 10 }, (_, index) => row(`a${index}`, 100 - index, index % 2 ? "Kava Bar" : null));
    const locations = [row("l1", 5, "Smoke/Head Shop")];
    const summary = tierSummary(accounts, locations);
    const bands = assignTiers(accounts);
    assert.deepEqual(summary.accounts.map((band) => [band.id, band.count, band.revenue, band.share]),
      bands.map((band) => [band.id, band.accounts.length, band.revenue, band.share]));
    assert.equal(summary.locations[0].count, 1);
    assert.deepEqual(summary.options, industryFilterOptions([...accounts, ...locations]));
    assert.ok(!("accounts" in summary.accounts[0]));
  });
});
