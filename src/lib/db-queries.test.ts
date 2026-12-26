import assert from "node:assert/strict";
import { test } from "node:test";
import { capped, type Sql } from "@/lib/db";

/** A stand-in for the driver: query objects that run through `execute` when awaited, like the real ones. */
/** The Date class when the file loaded, as a driver that captured it would use. */
const DriverDate = Date;

function fakeDriver(delayMs = 20) {
  const sent: string[] = [];
  let running = 0;
  let most = 0;
  const execute = async (data: { query: string; params: unknown[] }) => {
    sent.push(data.query);
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    running -= 1;
    return [{ query: data.query, params: data.params, at: data.query.includes("now()") ? new DriverDate() : sent.length }];
  };
  const make = (data: { query: string; params: unknown[] }) => {
    const item = {
      execute,
      then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
        return item.execute(data).then(resolve, reject);
      },
    };
    return item;
  };
  const sql = Object.assign((strings: TemplateStringsArray, ...values: unknown[]) => make({ query: strings.join("$?"), params: values }), {
    query: (query: string, params: unknown[] = []) => make({ query, params }),
    transaction: async () => [],
  });
  return { sql: capped(sql as unknown as Sql), sent, most: () => most };
}

test("identical reads running at the same time are sent once, and each caller gets its own copy", async () => {
  const { sql, sent } = fakeDriver();
  const [a, b, c] = (await Promise.all([
    sql.query("SELECT 1 WHERE x = $1", [1]),
    sql.query("SELECT 1 WHERE x = $1", [1]),
    sql.query("SELECT 1 WHERE x = $1", [2]),
  ])) as unknown as Record<string, unknown>[][];
  assert.equal(sent.length, 2);
  assert.deepEqual(a, b);
  assert.notEqual(a, b);
  assert.notEqual(a[0], b[0]);
  assert.deepEqual(c[0].params, [2]);
});

test("a read that starts after the first one finished is sent again", async () => {
  const { sql, sent } = fakeDriver(5);
  await sql.query("SELECT 2", []);
  await sql.query("SELECT 2", []);
  assert.equal(sent.length, 2);
});

test("writes are never shared, and a write makes the next read go to the database", async () => {
  const { sql, sent } = fakeDriver();
  const first = sql.query("SELECT 3", []);
  void first.then(() => undefined);
  await Promise.all([sql.query("UPDATE t SET a = 1", []), sql.query("UPDATE t SET a = 1", [])]);
  await Promise.all([sql.query("SELECT 3", []), first]);
  assert.deepEqual(
    sent.filter((query) => query.startsWith("UPDATE")),
    ["UPDATE t SET a = 1", "UPDATE t SET a = 1"],
  );
  assert.equal(sent.filter((query) => query === "SELECT 3").length, 2);
  for (const text of ["WITH x AS (DELETE FROM t RETURNING 1) SELECT 1", "SELECT 1 FROM t FOR UPDATE", "SELECT nextval('s')"]) {
    const before = sent.length;
    await Promise.all([sql.query(text, []), sql.query(text, [])]);
    assert.equal(sent.length - before, 2, text);
  }
});

test("no more than 16 queries run at once", async () => {
  const { sql, most } = fakeDriver(10);
  await Promise.all(Array.from({ length: 40 }, (_, index) => sql.query("SELECT $1", [index])));
  assert.equal(most(), 16);
});

test("the first caller changing its rows does not change what callers that joined get", async () => {
  const { sql, sent } = fakeDriver();
  // Started in this order, so the second joins the first (the driver's queries start when awaited or then-ed).
  const first = sql.query("SELECT 4", []).then((rows) => rows as Record<string, unknown>[]);
  const joined = sql.query("SELECT 4", []).then((rows) => rows as Record<string, unknown>[]);
  const mine = await first;
  mine[0].query = "changed";
  mine.length = 0;
  const theirs = await joined;
  assert.equal(sent.filter((query) => query === "SELECT 4").length, 1);
  assert.equal(theirs.length, 1);
  assert.equal(theirs[0].query, "SELECT 4");
});

test("a read sent while a write runs is not shared, so the writer's next read goes to the database", async () => {
  const { sql, sent } = fakeDriver();
  // The driver's queries start when awaited, so start both now: the read begins while the write runs.
  const write = sql.query("UPDATE t SET v = 2", []).then((rows) => rows);
  const other = sql.query("SELECT v FROM t", []).then((rows) => rows);
  await write;
  await Promise.all([sql.query("SELECT v FROM t", []), other]);
  assert.equal(sent.filter((query) => query === "SELECT v FROM t").length, 2);
});

test("callers that joined get dates of the current Date class, so a test that replaces Date still sees dates", async () => {
  const { sql } = fakeDriver();
  const RealDate = Date;
  class PinnedDate extends RealDate {}
  globalThis.Date = PinnedDate as DateConstructor;
  try {
    const first = sql.query("SELECT now()", []).then((rows) => rows as Record<string, unknown>[]);
    const joined = sql.query("SELECT now()", []).then((rows) => rows as Record<string, unknown>[]);
    await first;
    const [row] = await joined;
    assert.ok(row.at instanceof PinnedDate);
  } finally {
    globalThis.Date = RealDate;
  }
});
