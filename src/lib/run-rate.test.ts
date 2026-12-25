import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  averageRunRate,
  countsInAverage,
  locationRunRate,
  runRateWindow,
  runRateSql,
  runRateWindowLabel,
  selfDistributionStoreRate,
  tooEarlySql,
} from "@/lib/run-rate";

const AS_OF = "2026-12-24";

describe("runRateWindow", () => {
  it("is the 12 full calendar months before the as-of month", () => {
    assert.deepEqual(runRateWindow(AS_OF), { from: "2025-12-01", to: "2026-11-30" });
    assert.deepEqual(runRateWindow("2026-03-01"), { from: "2025-03-01", to: "2026-02-28" });
    assert.deepEqual(runRateWindow("2024-03-31"), { from: "2023-03-01", to: "2024-02-29" });
    assert.deepEqual(runRateWindow("2027-01-05"), { from: "2026-01-01", to: "2026-12-31" });
  });
});

describe("too early boundary", () => {
  it("59 days is too early, 60 days counts", () => {
    const base = { asOf: AS_OF, revenueWindow: 0, revenueToDate: 300 };
    assert.equal(locationRunRate({ ...base, firstOrder: "2026-10-26" })?.tooEarly, true); // 59 days
    assert.equal(locationRunRate({ ...base, firstOrder: "2026-10-25" })?.tooEarly, false); // 60 days
  });
});

describe("SQL twin", () => {
  // Lists sort, page and average in SQL; it must make the same cuts as locationRunRate.
  const sql = runRateSql({ first: "f", window: "w", toDate: "t" }, { asOf: "$9", from: "$8" });
  it("established is a first order on or before the window start, ÷ 12", () => {
    assert.match(sql, /WHEN f <= \$8::date THEN GREATEST\(w, 0\)::float8 \/ 12\b/);
  });
  it("newer is revenue to date ÷ max(1, days ÷ 30.44)", () => {
    assert.match(sql, /GREATEST\(t, 0\)::float8 \/ GREATEST\(1, \(\$9::date - f\)::float8 \/ 30\.44\)/);
  });
  it("too early is under 60 days", () => {
    assert.equal(tooEarlySql("f", "$9"), "(f IS NOT NULL AND ($9::date - f) < 60)");
  });
});

describe("locationRunRate", () => {
  it("10-day store: its first order is its starting monthly average", () => {
    const rate = locationRunRate({ firstOrder: "2026-12-14", asOf: AS_OF, revenueWindow: 0, revenueToDate: 450 });
    assert.equal(rate?.basis, "newer");
    assert.equal(rate?.months, 1);
    assert.equal(rate?.monthly, 450);
    assert.equal(rate?.annual, 5400);
    assert.equal(rate?.tooEarly, true);
    assert.equal(countsInAverage(rate), false);
  });

  it("45-day store: calculated and shown, but too early to average", () => {
    const rate = locationRunRate({ firstOrder: "2026-11-09", asOf: AS_OF, revenueWindow: 300, revenueToDate: 600 });
    assert.equal(rate?.daysAsCustomer, 45);
    assert.equal(rate?.tooEarly, true);
    assert.ok(Math.abs((rate?.monthly ?? 0) - 600 / (45 / 30.44)) < 1e-9);
    assert.equal(countsInAverage(rate), false);
  });

  it("4-month store: revenue since the first order ÷ months as a customer", () => {
    const rate = locationRunRate({ firstOrder: "2026-08-24", asOf: AS_OF, revenueWindow: 1500, revenueToDate: 2000 });
    assert.equal(rate?.basis, "newer");
    assert.equal(rate?.daysAsCustomer, 122);
    assert.ok(Math.abs((rate?.monthly ?? 0) - 2000 / (122 / 30.44)) < 1e-9);
    assert.equal(rate?.tooEarly, false);
    assert.equal(countsInAverage(rate), true);
  });

  it("15-month store: the last 12 full months ÷ 12, not its lifetime", () => {
    const rate = locationRunRate({ firstOrder: "2025-09-20", asOf: AS_OF, revenueWindow: 6000, revenueToDate: 9000 });
    assert.equal(rate?.basis, "established");
    assert.equal(rate?.monthly, 500);
    assert.equal(rate?.annual, 6000);
    assert.equal(rate?.from, "2025-12-01");
    assert.equal(rate?.to, "2026-11-30");
    assert.match(runRateWindowLabel(rate!), /Dec 2025 to Nov 2026/);
  });

  it("store that stopped ordering 8 months ago is still divided by 12", () => {
    // Ordered Dec 2025 to Apr 2026 only: $2,400 in the window.
    const rate = locationRunRate({ firstOrder: "2024-05-01", asOf: AS_OF, revenueWindow: 2400, revenueToDate: 10_000 });
    assert.equal(rate?.basis, "established");
    assert.equal(rate?.monthly, 200);
  });

  it("a first order on the first day of the window counts as established", () => {
    assert.equal(locationRunRate({ firstOrder: "2025-12-01", asOf: AS_OF, revenueWindow: 1200, revenueToDate: 1200 })?.basis, "established");
    assert.equal(locationRunRate({ firstOrder: "2025-12-02", asOf: AS_OF, revenueWindow: 1200, revenueToDate: 1200 })?.basis, "newer");
  });

  it("no paid order by the as-of date has no run rate", () => {
    assert.equal(locationRunRate({ firstOrder: null, asOf: AS_OF, revenueWindow: 0, revenueToDate: 0 }), null);
    assert.equal(locationRunRate({ firstOrder: "2027-01-02", asOf: AS_OF, revenueWindow: 0, revenueToDate: 0 }), null);
  });
});

describe("self-distribution chain", () => {
  it("shares the chain's run rate across its active locations", () => {
    const chain = locationRunRate({ firstOrder: "2023-02-01", asOf: AS_OF, revenueWindow: 168_000, revenueToDate: 400_000 });
    assert.equal(chain?.monthly, 14_000);
    const store = selfDistributionStoreRate(chain, 14);
    assert.equal(store?.monthly, 1000);
    assert.equal(store?.annual, 12_000);
    assert.equal(store?.basis, "established");
    assert.equal(selfDistributionStoreRate(chain, 0), chain);
  });
});

describe("averageRunRate", () => {
  it("leaves out too-early locations and those with nothing in their window, and counts them", () => {
    const average = averageRunRate([
      { monthly: 100, tooEarly: false },
      { monthly: 300, tooEarly: false },
      { monthly: 900, tooEarly: true },
      { monthly: 0, tooEarly: false },
      null,
    ]);
    assert.deepEqual(average, { monthly: 200, annual: 2400, counted: 2, tooEarly: 1, noRecentRevenue: 1 });
  });

  it("is null when nothing counts", () => {
    assert.equal(averageRunRate([{ monthly: 50, tooEarly: true }]).monthly, null);
  });
});
