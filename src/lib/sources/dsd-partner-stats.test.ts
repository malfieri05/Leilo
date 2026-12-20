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
        to: [{ key: "elite brands", salesTo: 400, skus: ["Lime Margarita – Single Can"], firstOrderDate: "2024-02-01" }],
      },
    );
    assert.equal(stats.salesTo, 400);
    assert.equal(stats.salesThrough, 1200);
    assert.equal(stats.accountCount, 3);
    assert.deepEqual(stats.skus, ["FG-12-RH", "FG-12-BO"]);
    assert.equal(stats.onboardingDate, "2024-02-01");
  });

  it("uses sales-to SKUs when the distributor has no through lines", () => {
    const stats = partnerCommerce(
      { slug: null, name: "Distribution Solutions" },
      {
        through: [],
        to: [
          {
            key: "distribution solutions",
            salesTo: 16654,
            skus: ["Noble Kava Extract (1kg)", "Pina Colada – Single Can"],
            firstOrderDate: "2022-08-25",
          },
        ],
      },
    );
    assert.deepEqual(stats.skus, ["Noble Kava Extract (1kg)", "Pina Colada – Single Can"]);
    assert.equal(stats.onboardingDate, "2022-08-25");
  });

  it("returns zeros when the partner has no orders", () => {
    const stats = partnerCommerce({ slug: null, name: "Corner Cash" }, { through: [], to: [] });
    assert.deepEqual(stats, { salesTo: 0, salesThrough: 0, accountCount: 0, skus: [], onboardingDate: null });
  });
});
