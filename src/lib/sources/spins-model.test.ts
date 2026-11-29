import assert from "node:assert/strict";
import test from "node:test";
import {
  includedInSpinsView,
  isLeiloBrand,
  matchesCompetitorSet,
  normalizeBrandName,
  parseSpinsQuery,
  resolveSpinsDumpId,
  spinsDumpLabel,
  spinsDumpSortKey,
  parseSpinsMeasure,
  spinsPartnerSlug,
  spinsQueryString,
  weightedSpinsMeasure,
} from "@/lib/sources/spins-model";

test("4-packs and items under $2,000 stay out of SPINS views", () => {
  assert.equal(includedInSpinsView({ Brand: "Leilo", "Dollar Sales": "$2,500", Item: "12oz can" }), true);
  assert.equal(includedInSpinsView({ Brand: "Leilo", "Dollar Sales": "$1,500", Item: "12oz can" }), false);
  assert.equal(includedInSpinsView({ Brand: "Leilo 4-pack", "Dollar Sales": "$9,000" }), false);
});

test("competitor names normalize and match the SPINS set", () => {
  assert.equal(normalizeBrandName("Edna’s"), "ednas");
  assert.equal(matchesCompetitorSet("hiyo"), true);
  assert.equal(matchesCompetitorSet("Edna's"), true);
  assert.equal(matchesCompetitorSet("Leilo"), false);
  assert.equal(isLeiloBrand("Leilo"), true);
  assert.equal(isLeiloBrand("Hiyo"), false);
});

test("a report and week window become the connection slug", () => {
  assert.equal(spinsPartnerSlug("brand-rank", 12), "brand-rank:12w");
  assert.equal(spinsPartnerSlug("sprouts-matrix", 4), "sprouts-matrix:4w");
});

test("competitor rate measures keep sheet formatting and weight by dollars", () => {
  assert.equal(parseSpinsMeasure("$3,117"), 3117);
  assert.equal(parseSpinsMeasure("1.3"), 1.3);
  assert.equal(parseSpinsMeasure(""), null);
  assert.equal(
    weightedSpinsMeasure([
      { weight: 100, value: 10 },
      { weight: 300, value: 2 },
    ]),
    4,
  );
});

test("parseSpinsQuery reads dump ids and drops region", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const query = parseSpinsQuery({ dump: id, report: "item-rank", weeks: "4", region: "california" });
  assert.equal(query.dump, id);
  assert.equal(query.report, "item-rank");
  assert.equal(query.weeks, 4);
  assert.equal("region" in query, false);
});

test("spinsDumpLabel prefers filename dates", () => {
  assert.equal(spinsDumpLabel(null, "SPINS Brand Rank 1/1/26 12 week.xlsx"), "1-1-26");
  assert.equal(spinsDumpLabel("2026-11-24T18:00:00.000Z", "11-1-26 brand rank 4 week"), "11-1-26");
  assert.equal(spinsDumpLabel("2026-11-20T18:00:00.000Z", "SPINS Item Rank 12 week"), "11-20-26");
  assert.ok(spinsDumpSortKey("2026-11-24T18:00:00.000Z", "11-1-26 brand rank 4 week") < "2026-11-24");
});

test("resolveSpinsDumpId falls back to newest", () => {
  const dumps = [{ id: "new" }, { id: "old" }];
  assert.equal(resolveSpinsDumpId(null, dumps), "new");
  assert.equal(resolveSpinsDumpId("stale", dumps), "new");
  assert.equal(resolveSpinsDumpId("old", dumps), "old");
});

test("spinsQueryString omits default dump", () => {
  const latest = "11111111-1111-4111-8111-111111111111";
  const query = parseSpinsQuery({});
  assert.equal(spinsQueryString({ ...query, dump: latest }, {}, latest), "");
  assert.equal(
    spinsQueryString({ ...query, dump: "22222222-2222-4222-8222-222222222222" }, {}, latest),
    "?dump=22222222-2222-4222-8222-222222222222",
  );
});
