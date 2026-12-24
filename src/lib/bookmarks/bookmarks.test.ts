import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NAME_MAX,
  VIEWS_MAX,
  bookmarkFor,
  cleanHref,
  cleanName,
  cleanViews,
  currentHref,
  moveItem,
  reorderIds,
  suggestedName,
  type Bookmark,
} from "@/lib/bookmarks/model";
import { addBookmark, deleteBookmark, readBookmarks, renameBookmark, reorderBookmarks, type Run } from "@/lib/bookmarks/store";

test("cleanHref keeps a path and query on this site only", () => {
  assert.equal(cleanHref("/sales?range=q2&year=2025"), "/sales?range=q2&year=2025");
  assert.equal(cleanHref("  /accounts/abc?level=locations#activity "), "/accounts/abc?level=locations#activity");
  // A full URL keeps only its path and query, so it cannot leave the site.
  assert.equal(cleanHref("https://evil.example/pod-gaps?owner=x"), "/pod-gaps?owner=x");
  assert.equal(cleanHref("//evil.example/x"), "/x");
  assert.equal(cleanHref("javascript:alert(1)"), null);
  assert.equal(cleanHref("/api/cron/sync"), null);
  assert.equal(cleanHref("/login?next=/"), null);
  assert.equal(cleanHref(""), null);
  assert.equal(cleanHref(42), null);
  assert.equal(cleanHref(`/sales?q=${"x".repeat(2100)}`), null);
});

test("cleanName trims, drops control characters and caps the length", () => {
  assert.equal(cleanName("  Q2   California \n"), "Q2 California");
  assert.equal(cleanName("\u0000\u0007"), null);
  assert.equal(cleanName("a".repeat(200))?.length, NAME_MAX);
  assert.equal(cleanName(null), null);
});

test("cleanViews keeps small plain objects with simple names", () => {
  assert.deepEqual(cleanViews({ "records-drawer": { kind: "orders" }, "bad name!": 1 }), { "records-drawer": { kind: "orders" } });
  assert.deepEqual(cleanViews([1, 2]), {});
  assert.deepEqual(cleanViews({ big: "x".repeat(VIEWS_MAX) }), {});
});

test("currentHref follows renamed pages and keeps the query", () => {
  const renamed = [{ from: "/fill-inventory", to: "/stock-status" }];
  assert.equal(currentHref("/fill-inventory?range=q3&year=2025", renamed), "/stock-status?range=q3&year=2025");
  assert.equal(currentHref("/fill-inventory", renamed), "/stock-status");
  assert.equal(currentHref("/fill-inventory-old?x=1", renamed), "/fill-inventory-old?x=1");
});

test("reorderIds keeps known ids once, then the rest", () => {
  assert.deepEqual(reorderIds(["a", "b", "c"], ["c", "x", "a", "c", 5]), ["c", "a", "b"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
});

test("bookmarkFor matches the exact view and suggestedName reads the period", () => {
  const mark = (id: string, href: string, team = false): Bookmark => ({ id, name: id, href, team, position: 0, views: {} });
  const list = { mine: [mark("m", "/sales?range=q2&year=2025")], team: [mark("t", "/pod-gaps", true)] };
  assert.equal(bookmarkFor(list, "/sales?range=q2&year=2025")?.id, "m");
  assert.equal(bookmarkFor(list, "/pod-gaps")?.id, "t");
  assert.equal(bookmarkFor(list, "/sales"), null);
  // Inside an open drawer, only a bookmark saved with that drawer counts.
  const drawer = { ...mark("d", "/sales?range=q2&year=2025"), views: { "metric-drawer": { metric: "revenue" } } };
  const both = { mine: [drawer, ...list.mine], team: [] };
  assert.equal(bookmarkFor(both, "/sales?range=q2&year=2025")?.id, "m");
  assert.equal(bookmarkFor(both, "/sales?range=q2&year=2025", { "metric-drawer": { metric: "revenue" } })?.id, "d");
  assert.equal(bookmarkFor(both, "/sales?range=q2&year=2025", { "metric-drawer": { metric: "orders" } }), null);
  assert.equal(suggestedName("Sales Overview", "range=q2&year=2025", { period: "Q2 2025", region: "California" }), "Sales Overview · Q2 2025 · California");
  assert.equal(suggestedName("POD Gaps", "q=sprouts", {}), 'POD Gaps · "sprouts"');
});

/** Records every query; answers SELECTs with `rows` and every write with one returned id. */
function recorder(rows: Record<string, unknown>[] = []) {
  const calls: { text: string; params: unknown[] }[] = [];
  const run: Run = async (text, params = []) => {
    calls.push({ text, params });
    if (/^\s*(INSERT|UPDATE)/.test(text)) return [{ id: "new" }];
    return rows;
  };
  return { run, calls };
}

const me = { email: "rep@leilo.test", admin: false };
const boss = { email: "admin@leilo.test", admin: true };

test("reading lists only this person's bookmarks and the team's", async () => {
  const { run, calls } = recorder([
    { id: "1", name: "Mine", href: "/sales", team: false, position: 0, views: {} },
    { id: "2", name: "Team", href: "/pod-gaps", team: true, position: 0, views: null },
  ]);
  const list = await readBookmarks(run, me.email);
  assert.deepEqual(
    list.mine.map((item) => item.id),
    ["1"],
  );
  assert.deepEqual(
    list.team.map((item) => item.id),
    ["2"],
  );
  assert.match(calls[0].text, /owner_email = \$1 AND NOT team\) OR team/);
  assert.deepEqual(calls[0].params, [me.email]);
});

test("every personal change is limited to the signed-in email", async () => {
  for (const work of [
    (run: Run) => renameBookmark(run, me, { id: "1", name: "New", team: false }),
    (run: Run) => deleteBookmark(run, me, { id: "1", team: false }),
    (run: Run) => reorderBookmarks(run, me, { ids: ["1"], team: false }),
    (run: Run) => addBookmark(run, me, { name: "A", href: "/sales", team: false, views: {} }),
  ]) {
    const { run, calls } = recorder([{ id: "1" }]);
    await work(run);
    const writes = calls.filter((call) => !/^\s*SELECT id, name, href/.test(call.text));
    assert.ok(writes.length > 0);
    for (const call of writes) {
      assert.match(call.text, /owner_email = \$\d+(::text)? AND NOT (b\.)?team|CASE WHEN \$2::boolean/);
      assert.ok(call.params.includes(me.email), call.text);
    }
  }
});

test("only admins add or change team bookmarks", async () => {
  for (const work of [
    (run: Run) => addBookmark(run, me, { name: "T", href: "/sales", team: true, views: {} }),
    (run: Run) => renameBookmark(run, me, { id: "2", name: "T", team: true }),
    (run: Run) => deleteBookmark(run, me, { id: "2", team: true }),
    (run: Run) => reorderBookmarks(run, me, { ids: ["2"], team: true }),
  ]) {
    const { run, calls } = recorder();
    const result = await work(run);
    assert.equal(result.ok, false);
    assert.equal(calls.length, 0, "no query runs for a refused team change");
  }
  const { run, calls } = recorder();
  const result = await deleteBookmark(run, boss, { id: "2", team: true });
  assert.equal(result.ok, true);
  assert.match(calls[0].text, /DELETE FROM user_bookmarks WHERE id::text = \$1 AND team$/);
});

test("a bad link or empty name is refused before any query", async () => {
  const { run, calls } = recorder();
  assert.equal((await addBookmark(run, me, { name: "x", href: "javascript:alert(1)", team: false, views: {} })).ok, false);
  assert.equal((await addBookmark(run, me, { name: "  ", href: "/sales", team: false, views: {} })).ok, false);
  assert.equal(calls.length, 0);
});
