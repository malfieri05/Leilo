import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { partnerCommerce } from "@/lib/sources/dsd-partner-stats";

describe("DSD partner stats", () => {
  it("matches a HubSpot name onto the order partner slug and billed company", () => {
    const stats = partnerCommerce(
      { slug: "elite-brands", name: "Elite Brands" },
      {
        through: [
          {
            key: "elite-brands",
            salesThrough: 1200,
            accountCount: 3,
            skus: ["FG-12-RH", "FG-12-BO"],
          },
        ],
        to: [{ key: "elite brands", salesTo: 400 }],
      },
    );
    assert.equal(stats.salesTo, 400);
    assert.equal(stats.salesThrough, 1200);
    assert.equal(stats.accountCount, 3);
    assert.deepEqual(stats.skus, ["FG-12-RH", "FG-12-BO"]);
  });

  it("returns zeros when the partner has no orders", () => {
    const stats = partnerCommerce({ slug: null, name: "Corner Cash" }, { through: [], to: [] });
    assert.deepEqual(stats, { salesTo: 0, salesThrough: 0, accountCount: 0, skus: [] });
  });
});
