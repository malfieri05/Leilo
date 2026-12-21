import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCtes } from "@/lib/directory/sql";
import { parseDirectoryScope } from "@/lib/directory/params";
import { matchEntries, searchQuery, searchResult, skuSearchTerm, type IndexEntry } from "@/lib/search/global-search";
import { runGlobalSearch } from "@/lib/search/global-search-load";
import { matchRank, SEARCH_GROUP_LIMIT, type SearchKind } from "@/lib/search/model";

function entry(kind: IndexEntry["kind"], title: string, text = title.toLowerCase()): IndexEntry {
  return { kind, id: `${kind}-${title}`, title, href: `/${kind}/${title}`, detail: [], pods: [], text };
}

const index: Record<SearchKind, IndexEntry[]> = {
  account: [entry("account", "Natural Grocers"), entry("account", "Sprouts Farmers Market"), entry("account", "Sprouts")],
  location: [
    entry("location", "Store #1", "store #1 \n sprouts farmers market \n 1 main st"),
    entry("location", "Kava Corner"),
  ],
  distributor: [entry("distributor", "Alabev", "alabev \n excludes sprouts")],
  sku: [entry("sku", "Drink Mix Berry – Single Stick", "drink mix berry – single stick \n berry \n kava powders")],
};

function searchIndex(entries: Record<SearchKind, IndexEntry[]>, raw: string) {
  const query = searchQuery(raw);
  return searchResult(query, {
    account: matchEntries(entries.account, query),
    location: matchEntries(entries.location, query),
    distributor: matchEntries(entries.distributor, query),
    sku: matchEntries(entries.sku, query),
  });
}

describe("global search", () => {
  it("trims what was typed", () => {
    assert.equal(searchQuery("  Sprouts "), "Sprouts");
    assert.equal(searchQuery("x".repeat(200)).length, 100);
  });

  it("needs at least two letters", async () => {
    const result = await runGlobalSearch(" s ");
    assert.deepEqual(result.ok ? result.groups : [], []);
  });

  it("limits the order scan to matching companies, or to the rows shown, only when asked", () => {
    const { scope } = parseDirectoryScope({});
    const matching = buildCtes({ organizationId: "org", scope, matching: "sprouts" });
    assert.equal(matching.params.includes("sprouts"), true);
    assert.match(matching.text, /strpos\(lower\(COALESCE\(NULLIF\(a\.name/);
    const only = buildCtes({ organizationId: "org", scope, only: { rootIds: ["r"], locationIds: ["l"] } });
    assert.match(only.text, /t\.root_id = ANY\(\$\d+::uuid\[\]\) OR a\.id = ANY/);
    assert.doesNotMatch(buildCtes({ organizationId: "org", scope }).text, /strpos|OR a\.id = ANY/);
  });

  it("groups matches by type in a fixed order and keeps the match count", () => {
    const result = searchIndex(index, "Sprouts");
    assert.ok(result.ok);
    assert.deepEqual(
      result.groups.map((group) => [group.kind, group.total]),
      [["account", 2], ["location", 1], ["distributor", 1]],
    );
  });

  it("puts the exact name first, then names starting with the query", () => {
    const result = searchIndex(index, "sprouts");
    assert.ok(result.ok);
    assert.deepEqual(result.groups[0]!.hits.map((hit) => hit.title), ["Sprouts", "Sprouts Farmers Market"]);
  });

  it("matches a location by its parent account, like the Locations list", () => {
    const result = searchIndex(index, "farmers market");
    assert.ok(result.ok);
    assert.deepEqual(result.groups.find((group) => group.kind === "location")?.hits.map((hit) => hit.title), ["Store #1"]);
  });

  it("links See all to each full list filtered to the query", () => {
    const result = searchIndex(index, "berry");
    assert.ok(result.ok);
    assert.equal(result.groups[0]!.moreHref, "/skus?q=berry");
    const accounts = searchIndex(index, "sprouts & co");
    assert.ok(accounts.ok);
    assert.equal(accounts.groups.length, 0);
  });

  it("shows at most the group limit", () => {
    const many = { ...index, account: Array.from({ length: 12 }, (_, at) => entry("account", `Kava ${at}`)) };
    const result = searchIndex(many, "kava");
    assert.ok(result.ok);
    assert.equal(result.groups[0]!.total, 12);
    assert.equal(result.groups[0]!.hits.length, SEARCH_GROUP_LIMIT);
    assert.equal("text" in result.groups[0]!.hits[0]!, false);
  });

  it("ranks exact, prefix, word prefix, then anywhere", () => {
    assert.deepEqual(
      ["kava", "Kava Works", "The Kava Bar", "Bikava"].map((name) => matchRank(name, "kava")),
      [0, 1, 2, 3],
    );
  });

  it("finds a Master SKU on the pricelist by flavor and format", () => {
    assert.equal(skuSearchTerm("Single Can", "Pina Colada"), "Pina Colada");
    assert.equal(skuSearchTerm("4-Pack", "Pina Colada"), "Pina Colada (4-Pack)");
    assert.equal(skuSearchTerm("Drink Mix Stick", "Berry"), "Berry Sticks");
    assert.equal(skuSearchTerm("Variety Pack", "Raspberry Hibiscus, Blackberry Orange, Tangerine Mango"), null);
    assert.equal(skuSearchTerm("Shot", ""), null);
  });
});
