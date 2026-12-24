import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  neverOrderedNotes,
  notShownLine,
  accountGaps,
  flavorSummary,
  gapRow,
  gapView,
  locationGaps,
  lostLabel,
  parseGapFilters,
  repGapCount,
  type GapBase,
  type GapItem,
  type GapLocationInput,
  type GapSnapshot,
} from "@/lib/pod-gaps/model";
import { fitTable, STARTING_FIT_CONFIG, type FitConfig } from "@/lib/product-fit/model";

const withFit = (base: GapBase, config: FitConfig = STARTING_FIT_CONFIG): GapSnapshot => ({
  ...base,
  fit: fitTable(base.locations, base.asOf, config),
});

const AS_OF = "2026-12-20";
const FLAVORS: GapSnapshot["flavors"] = [
  { kind: "can", flavor: "Tangerine Mango" },
  { kind: "can", flavor: "Moscow Mule" },
  { kind: "can", flavor: "Pina Colada" },
  { kind: "powder", flavor: "Berry" },
  { kind: "powder", flavor: "Orange" },
];

function loc(id: string, items: GapItem[], extra: Partial<GapLocationInput> = {}): GapLocationInput {
  return {
    id,
    name: `Store ${id}`,
    accountId: "acct",
    accountName: "Chain",
    hasParent: true,
    owner: "Ana",
    industry: "Grocery",
    state: "CA",
    status: "mature",
    channels: ["Direct"],
    partners: [],
    lastOrder: items.reduce((max, item) => (item.last > max ? item.last : max), "") || null,
    revenue12m: 1000,
    items,
    ...extra,
  };
}

describe("location gaps", () => {
  it("lists missing flavors only inside a product type the location buys", () => {
    const gaps = locationGaps(
      [
        { kind: "can", item: "Tangerine Mango", last: "2026-12-01" },
        { kind: "can", item: "Moscow Mule", last: "2026-11-01" },
      ],
      FLAVORS,
      AS_OF,
    );
    assert.deepEqual(gaps.missing.can, ["Pina Colada"]);
    assert.deepEqual(gaps.missing.powder, [], "never bought powder, so no powder flavors are missing");
    assert.deepEqual(gaps.never, ["powder", "extract", "flakes"]);
    assert.deepEqual(gaps.lost, []);
  });

  it("finds a lost flavor 90 days after its last order, with the date", () => {
    const gaps = locationGaps(
      [
        { kind: "can", item: "Tangerine Mango", last: "2026-12-01" },
        { kind: "can", item: "Moscow Mule", last: "2026-09-21" },
        { kind: "can", item: "Pina Colada", last: "2026-09-20" },
      ],
      FLAVORS,
      AS_OF,
    );
    // 2026-09-21 is exactly 90 days back: the POD counts keep it (ship_date > as of - 90 days is "after").
    assert.deepEqual(gaps.lost, [
      { kind: "can", flavor: "Moscow Mule", last: "2026-09-21" },
      { kind: "can", flavor: "Pina Colada", last: "2026-09-20" },
    ]);
  });

  it("uses the same 90-day line as the POD counts", () => {
    const edge = locationGaps([{ kind: "extract", item: "", last: "2026-09-21" }], FLAVORS, AS_OF);
    assert.equal(edge.lost.length, 1, "as of 2026-12-20, the window starts after 2026-09-21");
    const inside = locationGaps([{ kind: "extract", item: "", last: "2026-09-22" }], FLAVORS, AS_OF);
    assert.equal(inside.lost.length, 0);
  });

  it("treats a powder-only buyer as missing powder flavors and never buying the other three types", () => {
    const gaps = locationGaps([{ kind: "powder", item: "Berry", last: "2026-12-10" }], FLAVORS, AS_OF);
    assert.deepEqual(gaps.missing.powder, ["Orange"]);
    assert.deepEqual(gaps.missing.can, []);
    assert.deepEqual(gaps.never, ["can", "extract", "flakes"]);
  });

  it("does not guess flavors for cans bought with the flavor not reported", () => {
    const gaps = locationGaps([{ kind: "can", item: "", last: "2026-06-01" }], FLAVORS, AS_OF);
    assert.deepEqual(gaps.missing.can, []);
    assert.deepEqual(gaps.flavorsUnknown, ["can"]);
    assert.deepEqual(gaps.never, ["powder", "extract", "flakes"]);
    assert.deepEqual(gaps.lost, [{ kind: "can", flavor: null, last: "2026-06-01" }]);
    assert.equal(lostLabel(gaps.lost[0]), "Cans (flavor not reported)");
  });

  it("does not call old flavors lost or missing while recent cans come with no flavor", () => {
    const items: GapItem[] = [
      { kind: "can", item: "Tangerine Mango", last: "2025-11-01" },
      { kind: "can", item: "", last: "2026-12-10" },
      { kind: "powder", item: "Berry", last: "2025-11-01" },
    ];
    const gaps = locationGaps(items, FLAVORS, AS_OF);
    assert.deepEqual(gaps.flavorsUnknown, ["can"]);
    assert.deepEqual(gaps.missing.can, []);
    // Powder is unaffected: Orange is missing and Berry is lost.
    assert.deepEqual(gaps.missing.powder, ["Orange"]);
    assert.deepEqual(gaps.lost, [{ kind: "powder", flavor: "Berry", last: "2025-11-01" }]);
    // An old no-flavor order next to known flavors still leaves the flavors known.
    const old = locationGaps(
      [
        { kind: "can", item: "Tangerine Mango", last: "2026-12-01" },
        { kind: "can", item: "", last: "2025-01-01" },
      ],
      FLAVORS,
      AS_OF,
    );
    assert.deepEqual(old.missing.can, ["Moscow Mule", "Pina Colada"]);
  });

  it("keeps the four product types apart", () => {
    const gaps = locationGaps(
      [
        { kind: "extract", item: "", last: "2026-12-01" },
        { kind: "flakes", item: "", last: "2025-01-01" },
      ],
      FLAVORS,
      AS_OF,
    );
    assert.deepEqual(gaps.never, ["can", "powder"]);
    assert.deepEqual(gaps.lost, [{ kind: "flakes", flavor: null, last: "2025-01-01" }]);
    assert.deepEqual(gaps.current.kinds, ["extract"]);
  });
});

describe("POD gaps page", () => {
  const snapshot: GapSnapshot = withFit({
    asOf: AS_OF,
    flavors: FLAVORS,
    loadedThrough: [],
    locations: [
      loc("a", [{ kind: "can", item: "Tangerine Mango", last: "2026-12-01" }], { revenue12m: 500 }),
      loc("b", [{ kind: "can", item: "Tangerine Mango", last: "2026-12-01" }], { revenue12m: 900 }),
      loc("c", [{ kind: "can", item: "Moscow Mule", last: "2026-08-01" }], { status: "past", revenue12m: 5000 }),
      loc("d", [{ kind: "powder", item: "Berry", last: "2026-12-01" }], { state: "FL", channels: ["KEHE"], owner: null }),
    ],
  });

  it("hides past customers by default and sorts active, then revenue", () => {
    const view = gapView(snapshot, parseGapFilters({}));
    assert.deepEqual(
      view.rows.map((row) => row.id),
      ["d", "b", "a"],
    );
    assert.equal(view.counts.past, 1);
    const all = gapView(snapshot, parseGapFilters({ show: "all" }));
    assert.deepEqual(
      all.rows.map((row) => row.id),
      ["d", "b", "a", "c"],
    );
  });

  it("filters by region, channel, owner and gap type", () => {
    assert.deepEqual(
      gapView(snapshot, parseGapFilters({ region: "southeast" })).rows.map((row) => row.id),
      ["d"],
    );
    assert.deepEqual(
      gapView(snapshot, parseGapFilters({ channel: "kehe" })).rows.map((row) => row.id),
      ["d"],
    );
    assert.deepEqual(
      gapView(snapshot, parseGapFilters({ owner: "Unassigned" })).rows.map((row) => row.id),
      ["d"],
    );
    assert.deepEqual(gapView(snapshot, parseGapFilters({ gap: "lost", show: "all" })).rows.map((row) => row.id), ["c"]);
  });

  it("counts a rep's gaps the same as the page filtered to that rep", () => {
    for (const owner of [null, "Unassigned", "Nobody"]) {
      for (const region of ["nationwide", "southeast", "california"] as const) {
        const page = gapView(snapshot, { ...parseGapFilters({}), region, owner: owner ?? "" }).counts.locations;
        assert.equal(repGapCount(snapshot, owner, region), page, `${owner} ${region}`);
      }
    }
  });

  it("summarizes each flavor over active locations", () => {
    const rows = snapshot.locations.map((row) => gapRow(row, snapshot));
    const summary = flavorSummary(rows, snapshot);
    const mango = summary.find((row) => row.flavor === "Tangerine Mango")!;
    assert.deepEqual({ carrying: mango.carrying, notCarrying: mango.notCarrying, lost: mango.lostRecently }, { carrying: 2, notCarrying: 0, lost: 0 });
    const mule = summary.find((row) => row.flavor === "Moscow Mule")!;
    assert.equal(mule.carrying, 0);
    assert.equal(mule.notCarrying, 2, "the two active can stores carry cans but not Moscow Mule");
    assert.equal(mule.lostRecently, 1, "store c last bought it on Aug 1, which crossed the 90-day line in the last 90 days");
  });

  it("rolls an account up to stores carrying each flavor", () => {
    const rows = snapshot.locations.map((row) => gapRow(row, snapshot));
    const account = accountGaps(rows, snapshot);
    assert.equal(account.orderingStores, 3);
    assert.equal(account.flavors.find((row) => row.flavor === "Tangerine Mango")!.stores, 2);
    assert.equal(account.flavors.find((row) => row.flavor === "Berry")!.stores, 1);
    assert.deepEqual(account.never, ["extract", "flakes"]);
    assert.equal(account.lostPods, 1);
  });

  it("shows 100 rows at a time", () => {
    assert.equal(parseGapFilters({}).limit, 100);
    assert.equal(parseGapFilters({ limit: "200" }).limit, 200);
    assert.equal(parseGapFilters({ limit: "7" }).limit, 100);
  });
});

describe("product opportunities", () => {
  // Two Industry Types of 10 active stores each. Every store buys cans of every flavor, so only product types are gaps.
  const allCans = [
    { kind: "can" as const, item: "Tangerine Mango", last: "2026-12-01" },
    { kind: "can" as const, item: "Moscow Mule", last: "2026-12-01" },
    { kind: "can" as const, item: "Pina Colada", last: "2026-12-01" },
  ];
  const stores = (industry: string, count: number, extra: GapItem[] = []) =>
    Array.from({ length: count }, (_, n) => loc(`${industry}-${n}`, [...allCans, ...(n < 3 ? extra : [])], { industry }));
  const base: GapBase = {
    asOf: AS_OF,
    flavors: FLAVORS.filter((flavor) => flavor.kind === "can"),
    loadedThrough: [],
    locations: [
      // 3 of 10 bought extract (30%): Auto makes extract a fit for the other 7.
      ...stores("Smoke/Head Shop", 10, [{ kind: "extract", item: "", last: "2026-11-01" }]),
      // Liquor stores: powder, extract and flakes are Never, so nothing is flagged.
      ...stores("Liquor Store", 10),
    ],
  };
  const snapshot = withFit(base);

  it("flags only never-ordered types that fit the Industry Type", () => {
    const smoke = gapRow(snapshot.locations.find((row) => row.id === "Smoke/Head Shop-5")!, snapshot);
    assert.deepEqual(smoke.never, ["powder", "extract", "flakes"]);
    assert.deepEqual(smoke.opportunities, ["extract"]);
    const buyer = gapRow(snapshot.locations.find((row) => row.id === "Smoke/Head Shop-0")!, snapshot);
    assert.deepEqual(buyer.opportunities, []);
    const liquor = gapRow(snapshot.locations.find((row) => row.id === "Liquor Store-0")!, snapshot);
    assert.deepEqual(liquor.never, ["powder", "extract", "flakes"]);
    assert.deepEqual(liquor.opportunities, []);
  });

  it("drops locations with no gap left, and counts the rest", () => {
    const view = gapView(snapshot, parseGapFilters({}));
    assert.equal(view.counts.locations, 7);
    assert.equal(view.counts.opportunity, 7);
    assert.ok(view.rows.every((row) => row.industry === "Smoke/Head Shop"));
    assert.equal(repGapCount(snapshot, null, "nationwide"), 7);
  });

  it("follows the rules: Always flags every never-ordered store, whatever its peers buy", () => {
    const always = withFit(base, { ...STARTING_FIT_CONFIG, rules: { "Liquor Store": { powder: "always" } } });
    assert.equal(gapView(always, parseGapFilters({})).counts.opportunity, 17);
    const liquor = gapRow(always.locations.find((row) => row.id === "Liquor Store-0")!, always);
    assert.deepEqual(liquor.opportunities, ["powder"]);
  });

  it("reads the old gap name in saved links", () => {
    assert.deepEqual(parseGapFilters({ gap: "never,lost" }).gap, ["opportunity", "lost"]);
  });

  it("counts every never-ordered type when asked", () => {
    const liquor = gapRow(snapshot.locations.find((row) => row.id === "Liquor Store-0")!, snapshot, true);
    assert.deepEqual(liquor.opportunities, ["powder", "extract", "flakes"]);
  });

  it("shows every never-ordered type with Show all, and the old count comes back", () => {
    const filters = parseGapFilters({ types: "all" });
    assert.equal(filters.types, "all");
    const view = gapView(snapshot, filters);
    assert.equal(view.counts.opportunity, 20);
    assert.equal(parseGapFilters({}).types, "fit");
  });

  it("filters by product type: only gaps of those types count", () => {
    const filters = parseGapFilters({ product: "powder,nonsense" });
    assert.deepEqual(filters.product, ["powder"]);
    assert.equal(gapView(snapshot, filters).counts.locations, 0);
    assert.equal(gapView(snapshot, parseGapFilters({ product: "extract" })).counts.opportunity, 7);
    const all = gapView(snapshot, parseGapFilters({ product: "powder", types: "all" }));
    assert.equal(all.counts.opportunity, 20);
    assert.ok(all.rows.every((row) => row.opportunities.join() === "powder" && row.lost.length === 0));
  });

  it("gives each opportunity its reason, and says why the others are not shown", () => {
    const smoke = gapRow(snapshot.locations.find((row) => row.id === "Smoke/Head Shop-5")!, snapshot);
    const notes = neverOrderedNotes(smoke, snapshot.fit);
    assert.deepEqual(
      notes.map((note) => [note.kind, note.fit, note.reason]),
      [
        ["powder", false, "no Smoke/Head Shop stores carry it"],
        ["extract", true, "30% of Smoke/Head Shop stores carry it"],
        ["flakes", false, "no Smoke/Head Shop stores carry it"],
      ],
    );
    assert.equal(notShownLine(notes), "Not shown: Kava powder, Kava flakes, no Smoke/Head Shop stores carry it");
    const liquor = gapRow(snapshot.locations.find((row) => row.id === "Liquor Store-0")!, snapshot);
    assert.equal(notShownLine(neverOrderedNotes(liquor, snapshot.fit)), "Not shown: Kava powder, Kava extract, Kava flakes, not a fit for Liquor Store");
    const always = withFit(base, { ...STARTING_FIT_CONFIG, rules: { "Liquor Store": { powder: "always" } } });
    assert.equal(neverOrderedNotes(liquor, always.fit)[0].reason, "marked as a fit");
  });

  it("rolls an account's opportunities up across its active stores", () => {
    const rows = snapshot.locations.filter((row) => row.industry === "Smoke/Head Shop").map((row) => gapRow(row, snapshot));
    assert.deepEqual(accountGaps(rows, snapshot).opportunities, [{ kind: "extract", stores: 7, of: 10 }]);
  });
});
