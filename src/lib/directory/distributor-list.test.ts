import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyDirectoryPrefs, columnsFor, defaultColumns } from "@/lib/directory/columns";
import { pageDistributors, statusWords, territoryStates, throughChangePct } from "@/lib/directory/distributor-list";
import { parseDirectoryScope, parseDistributorFilters, type SearchInput } from "@/lib/directory/params";
import type { DistributorRow } from "@/lib/directory/types";
import { parseDistributorTerritory } from "@/lib/dsd/territory-states";
import { viewFilterSummary } from "@/lib/export/view-context";

const { scope } = parseDirectoryScope({}, new Date("2026-06-15T12:00:00Z"));

function row(patch: Partial<DistributorRow> & { name: string }): DistributorRow {
  return {
    id: patch.name,
    hubspotId: null,
    hubspotUrl: null,
    kind: "dsd",
    status: "active",
    industryType: null,
    hubspotType: null,
    owner: null,
    territory: null,
    states: [],
    address: null,
    throughKey: null,
    throughKeys: [],
    firstOrderDate: null,
    hasThroughData: true,
    lastOrder: null,
    salesTo: 0,
    priorSalesTo: 0,
    salesThrough: 0,
    priorSalesThrough: 0,
    accountsServed: 0,
    locationsServed: 0,
    skusCarried: 0,
    mixPods: 0,
    extractPods: 0,
    flakesPods: 0,
    cansUnreported: false,
    canPodsOf: 6,
    mixPodsOf: 3,
    skuFormats: [],
    otherProducts: [],
    fillRatePct: null,
    ...patch,
  };
}

const ROWS = [
  row({ name: "Alpha", salesThrough: 100, states: ["CA"], territory: "CA: San Diego County", owner: "Pat" }),
  row({ name: "Bravo", salesThrough: 300, states: ["LA"], territory: "All of LA" }),
  row({ name: "Charlie", hasThroughData: false, states: ["CA"] }),
  row({ name: "Kehe", kind: "kehe", salesThrough: 900, states: ["IL"], fillRatePct: 91 }),
  row({ name: "Oldco", status: "past", states: ["CA"] }),
  row({ name: "Old other", kind: "other", status: "past", states: ["TX"] }),
  row({ name: "Maybe", kind: "other", status: "prospect", states: ["CA"] }),
];

const list = (input: SearchInput) => pageDistributors(ROWS, scope, parseDistributorFilters(input));
const names = (input: SearchInput) => list(input).rows.map((item) => item.name);

describe("distributor directory", () => {
  it("shows active distributors first by sales through, with missing data last", () => {
    assert.deepEqual(names({}), ["Kehe", "Bravo", "Alpha", "Charlie"]);
    assert.deepEqual(names({ sort: "salesThrough", dir: "asc" }), ["Alpha", "Bravo", "Kehe", "Charlie"]);
    assert.deepEqual(names({ sort: "name" }), ["Alpha", "Bravo", "Charlie", "Kehe"]);
  });

  it("counts type tiles for the chosen status and past distributors on their own", () => {
    assert.deepEqual(list({}).tileCounts, { all: 4, dsd: 3, kehe: 1, unfi: 0, other: 0, past: 2 });
    assert.deepEqual(list({ status: "all" }).tileCounts, { all: 7, dsd: 4, kehe: 1, unfi: 0, other: 2, past: 2 });
    assert.deepEqual(list({ status: "prospect" }).tileCounts, { all: 1, dsd: 0, kehe: 0, unfi: 0, other: 1, past: 2 });
  });

  it("keeps the type tiles on active while the Past tile is on", () => {
    const past = list({ status: "past" });
    assert.equal(past.total, 2);
    assert.deepEqual(past.tileCounts, list({}).tileCounts);
  });

  it("does not let the type filter change the tile counts", () => {
    const kehe = list({ kind: "kehe" });
    assert.equal(kehe.total, 1);
    assert.deepEqual(kehe.tileCounts, list({}).tileCounts);
  });

  it("makes every type tile match the list it opens", () => {
    for (const status of ["active", "past", "prospect", "all"]) {
      const { tileCounts } = list({ status });
      const target = status === "past" ? "active" : status;
      assert.equal(tileCounts.all, list({ status: target }).total);
      for (const kind of ["dsd", "kehe", "unfi", "other"] as const) {
        assert.equal(tileCounts[kind], list({ status: target, kind }).total);
      }
      assert.equal(tileCounts.past, list({ status: "past" }).total);
    }
  });

  it("narrows tiles and rows by search, territory state, and owner", () => {
    assert.deepEqual(names({ q: "san diego" }), ["Alpha"]);
    assert.deepEqual(names({ state: "ca" }), ["Alpha", "Charlie"]);
    assert.equal(list({ state: "CA" }).tileCounts.past, 1);
    assert.deepEqual(names({ owner: "Pat" }), ["Alpha"]);
  });

  it("does not narrow the page heading by filters", () => {
    assert.deepEqual(list({ q: "alpha" }).universe, { active: 4, past: 2, prospect: 1 });
  });

  it("lands on the last page when the page number is too high", () => {
    const page = list({ page: "9" });
    assert.equal(page.page, 1);
    assert.equal(page.rows.length, 4);
    const second = pageDistributors(ROWS, scope, { ...parseDistributorFilters({}), page: 9, pageSize: 3 });
    assert.equal(second.page, 2);
    assert.deepEqual(second.rows.map((item) => item.name), ["Charlie"]);
  });

  it("has no change without sales-through data or a prior period", () => {
    assert.equal(throughChangePct({ hasThroughData: true, salesThrough: 150, priorSalesThrough: 100 }), 50);
    assert.equal(throughChangePct({ hasThroughData: true, salesThrough: 150, priorSalesThrough: 0 }), null);
    assert.equal(throughChangePct({ hasThroughData: false, salesThrough: 150, priorSalesThrough: 100 }), null);
  });

  it("finds the states of counties and metros, then falls back to the home state", () => {
    const states = (text: string | null, home: string | null) => territoryStates(parseDistributorTerritory(text), home);
    assert.deepEqual(states("GA: statewide, all counties. MA and RI: all counties.", "NY"), ["GA", "MA", "RI"]);
    assert.deepEqual(states("CA counties: Los Angeles, Orange.", "NV"), ["CA"]);
    assert.deepEqual(states("Greater Las Vegas, NV area", "CA"), ["NV"]);
    assert.deepEqual(states(null, "TX"), ["TX"]);
    assert.deepEqual(states("To be decided", null), []);
  });

  it("names the statuses in words", () => {
    assert.equal(statusWords(["active"]), "active");
    assert.equal(statusWords(["past", "active"]), "active and past");
    assert.equal(statusWords(["active", "past", "prospect"]), "");
  });
});

describe("distributor columns", () => {
  it("hides the optional columns until they are turned on", () => {
    const shown = applyDirectoryPrefs({}, "distributors", null).columns;
    assert.deepEqual(shown, defaultColumns("distributors"));
    assert.ok(!shown.includes("fillRate"));
    const all = applyDirectoryPrefs({ cols: "all" }, "distributors", null).columns;
    assert.deepEqual(all, columnsFor("distributors").map((column) => column.id));
  });

  it("shows the default columns in order", () => {
    const labels = columnsFor("distributors").filter((column) => !column.optional).map((column) => column.label);
    assert.deepEqual(labels, [
      "Distributor",
      "Type",
      "Territory",
      "Status",
      "Accounts served",
      "Locations served",
      "Sales to",
      "Sales through",
      "Can PODs",
      "Kava powder PODs",
      "Kava extract PODs",
      "Kava flakes PODs",
      "Can velocity",
      "Last order",
      "Open in HubSpot",
    ]);
  });

  it("lists the active filters for export", () => {
    const summary = viewFilterSummary("/distributors", "?kind=dsd&state=ca");
    assert.match(summary, /Nationwide/);
    assert.match(summary, /Status active/);
    assert.match(summary, /Type DSD partner/);
    assert.match(summary, /State \/ territory CA/);
  });
});
