import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACCOUNT_COLUMNS,
  applyDirectoryPrefs,
  columnsFor,
  parsePrefsCookie,
  sanitizeColumns,
} from "@/lib/directory/columns";
import { directoryQueryString, parseDirectoryFilters } from "@/lib/directory/params";

const cookie = (value: unknown) => encodeURIComponent(JSON.stringify(value));

describe("directory column prefs", () => {
  it("keeps the name column and table order when sanitizing", () => {
    const ids = sanitizeColumns(["status", "bogus", "revenue"], "accounts");
    assert.equal(ids[0], ACCOUNT_COLUMNS[0].id);
    assert.ok(ids.includes("status"));
    assert.ok(ids.includes("revenue"));
    assert.ok(!ids.includes("bogus"));
    const order = columnsFor("accounts").map((column) => column.id);
    assert.deepEqual(
      ids,
      order.filter((id) => ids.includes(id)),
    );
  });

  it("ignores a broken or foreign cookie", () => {
    assert.deepEqual(parsePrefsCookie("not json", "accounts"), {});
    assert.deepEqual(parsePrefsCookie(cookie({ sort: "nope", size: 7, dir: "up" }), "accounts"), {});
  });

  it("uses the cookie only for what the URL leaves out", () => {
    const saved = cookie({ sort: "name", dir: "asc", size: 25 });
    const fromCookie = applyDirectoryPrefs({}, "accounts", saved);
    assert.equal(fromCookie.input.sort, "name");
    assert.equal(fromCookie.input.size, "25");
    assert.equal(fromCookie.remembered, true);

    const fromUrl = applyDirectoryPrefs({ sort: "revenue", dir: "desc" }, "accounts", saved);
    assert.equal(fromUrl.input.sort, "revenue");
    assert.equal(fromUrl.input.dir, "desc");
  });

  it("shows every column by default and honours cols=all", () => {
    const every = columnsFor("locations").map((column) => column.id);
    assert.deepEqual(applyDirectoryPrefs({}, "locations", null).columns, every);
    assert.deepEqual(applyDirectoryPrefs({ cols: "all" }, "locations", cookie({ cols: ["status"] })).columns, every);
  });
});

describe("last order date range", () => {
  it("parses lastFrom and lastTo and writes them back", () => {
    const filters = parseDirectoryFilters({ lastFrom: "2026-01-01", lastTo: "2026-03-31" }, "accounts");
    assert.equal(filters.lastOrderFrom, "2026-01-01");
    assert.equal(filters.lastOrderTo, "2026-03-31");
    const qs = directoryQueryString({ region: "nationwide", range: "ytd", from: null, to: null }, "accounts", filters);
    assert.match(qs, /lastFrom=2026-01-01/);
    assert.match(qs, /lastTo=2026-03-31/);
  });

  it("drops malformed dates", () => {
    const filters = parseDirectoryFilters({ lastFrom: "yesterday", lastTo: "2026-13-45" }, "accounts");
    assert.equal(filters.lastOrderFrom, "");
    assert.equal(filters.lastOrderTo, "");
  });

  it("shows a new default column once to someone with a saved list, then respects hiding it", () => {
    const old = parsePrefsCookie(cookie({ cols: ["name", "salesTo"] }), "distributors");
    assert.deepEqual(old.cols, ["name", "salesTo", "canVelocity"]);
    const hidden = parsePrefsCookie(cookie({ v: 2, cols: ["name", "salesTo"] }), "distributors");
    assert.deepEqual(hidden.cols, ["name", "salesTo"]);
  });
});
