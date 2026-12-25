import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { averagedLocations, type LocationRunRateRow } from "@/lib/run-rate-load";
import { averageRunRate } from "@/lib/run-rate";

const row = (patch: Partial<LocationRunRateRow>): LocationRunRateRow => ({
  locationId: "x",
  rootId: "x",
  firstOrder: "2024-01-01",
  monthly: 1000,
  tooEarly: false,
  share: 1,
  selfDistribution: false,
  distributor: false,
  ...patch,
});

describe("locations an average counts", () => {
  it("counts each active store of a self-distribution chain once, at the chain's rate ÷ its stores", () => {
    const plain = Array.from({ length: 9 }, (_, i) => row({ locationId: `p${i}`, rootId: `p${i}` }));
    // Chain at $20,000 a month over 10 active stores; the orders sit on two of them.
    const chain = [
      row({ locationId: "c1", rootId: "c", monthly: 2000, share: 10, selfDistribution: true }),
      row({ locationId: "c2", rootId: "c", monthly: 2000, share: 10, selfDistribution: true }),
    ];
    const rows = averagedLocations([...plain, ...chain]);
    assert.equal(rows.length, 19);
    const average = averageRunRate(rows);
    assert.equal(Math.round(average.monthly ?? 0), Math.round((9 * 1000 + 10 * 2000) / 19));
  });

  it("leaves distributors and sub-distributors out of the average", () => {
    const stores = [row({ locationId: "a", rootId: "a", monthly: 100 }), row({ locationId: "b", rootId: "b", monthly: 200 })];
    const subDistributor = row({ locationId: "d", rootId: "d", monthly: 900, distributor: true });
    const rows = averagedLocations([...stores, subDistributor]);
    assert.deepEqual(rows.map((item) => item.locationId), ["a", "b"]);
    assert.equal(averageRunRate(rows).monthly, 150);
  });

  it("still counts a self-distribution chain when one of its rows is a distributor", () => {
    const chain = [
      row({ locationId: "c1", rootId: "c", monthly: 300, share: 3, selfDistribution: true, distributor: true }),
      row({ locationId: "c2", rootId: "c", monthly: 300, share: 3, selfDistribution: true }),
    ];
    const rows = averagedLocations(chain);
    assert.equal(rows.length, 3);
    assert.ok(rows.every((item) => item.locationId === "c2"));
  });
});
