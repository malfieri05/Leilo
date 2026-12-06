import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { priorOpenBucketIncludes, priorYearBucket, sumTrendSeries, trendPointsFromMap } from "@/lib/sources/trend-buckets";

describe("prior year trend buckets", () => {
  it("shifts monthly buckets by one calendar year", () => {
    assert.equal(priorYearBucket("2026-11-01", "month"), "2025-11-01");
    assert.equal(priorYearBucket("2026-01-01", "month"), "2025-01-01");
  });

  it("shifts weekly buckets by 52 weeks", () => {
    assert.equal(priorYearBucket("2026-03-02", "week"), "2025-03-03");
  });

  it("attaches last year's value without adding last year to the spine", () => {
    const byBucket = new Map([
      ["2025-11-01", 200],
      ["2026-11-01", 100],
    ]);
    const points = trendPointsFromMap(["2026-11-01"], byBucket, "month");
    assert.equal(points.length, 1);
    assert.equal(points[0]?.value, 100);
    assert.equal(points[0]?.priorYearValue, 200);
    assert.match(points[0]?.label ?? "", /Nov 2026/);
  });

  it("names the open month by the day the range ends", () => {
    const points = trendPointsFromMap(["2026-11-01", "2026-12-01"], new Map(), "month", new Map(), "2026-12-06");
    assert.equal(points[0]?.label, "Nov 2026");
    assert.equal(points[0]?.tooltipLabel, undefined);
    assert.equal(points[1]?.label, "Dec 2026");
    assert.equal(points[1]?.tooltipLabel, "Dec 6, 2026");
  });

  it("leaves a closed month on the month label", () => {
    const points = trendPointsFromMap(["2026-10-01"], new Map(), "month", new Map(), "2026-10-31");
    assert.equal(points[0]?.label, "Oct 2026");
    assert.equal(points[0]?.tooltipLabel, undefined);
  });

  it("names an open week by the day the range ends", () => {
    const points = trendPointsFromMap(["2026-11-30"], new Map(), "week", new Map(), "2026-12-02");
    assert.equal(points[0]?.tooltipLabel, "Dec 2, 2026");
  });

  it("reads the clipped prior map without shrinking the bar itself", () => {
    const full = new Map([
      ["2025-12-01", 200],
      ["2026-12-01", 55],
    ]);
    const clipped = new Map([
      ["2025-12-01", 40],
      ["2026-12-01", 55],
    ]);
    const points = trendPointsFromMap(["2025-12-01", "2026-12-01"], full, "month", clipped);
    assert.equal(points[0]?.value, 200);
    assert.equal(points[1]?.value, 55);
    assert.equal(points[1]?.priorYearValue, 40);
  });
});

describe("prior open bucket clip", () => {
  it("drops the rest of last December when the range ends on Dec 6", () => {
    assert.equal(priorOpenBucketIncludes("2025-12-20", "2026-12-06", "month"), false);
    assert.equal(priorOpenBucketIncludes("2025-12-06", "2026-12-06", "month"), true);
    assert.equal(priorOpenBucketIncludes("2025-11-30", "2026-12-06", "month"), true);
  });

  it("keeps a closed prior month through its last day", () => {
    assert.equal(priorOpenBucketIncludes("2025-10-31", "2026-10-31", "month"), true);
    assert.equal(priorOpenBucketIncludes("2025-10-01", "2026-10-31", "month"), true);
  });

  it("clips the open prior week through the same weekday last year", () => {
    assert.equal(priorOpenBucketIncludes("2025-12-04", "2026-12-02", "week"), false);
    assert.equal(priorOpenBucketIncludes("2025-12-03", "2026-12-02", "week"), true);
    assert.equal(priorOpenBucketIncludes("2025-11-30", "2026-12-02", "week"), true);
  });
});

describe("sumTrendSeries", () => {
  it("adds matching buckets across channel series", () => {
    const points = sumTrendSeries([
      {
        id: "Direct",
        label: "Direct",
        points: [
          { label: "Jan 2026", value: 10, priorYearValue: 4 },
          { label: "Feb 2026", value: 20, priorYearValue: 5 },
        ],
      },
      {
        id: "KEHE",
        label: "KEHE",
        points: [
          { label: "Jan 2026", value: 3, priorYearValue: 1 },
          { label: "Feb 2026", value: 7, priorYearValue: 2 },
        ],
      },
    ]);
    assert.deepEqual(points, [
      { label: "Jan 2026", value: 13, priorYearValue: 5 },
      { label: "Feb 2026", value: 27, priorYearValue: 7 },
    ]);
  });
});
