import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ReorderRow } from "@/lib/reorder/model";
import { REASON_MAX, cleanReason, hiddenCountLabel, isStillHidden, splitHidden, splitTop, type HideKind } from "@/lib/reps/hidden";
import { hideRecord, readHidden, restoreRecord, type Run } from "@/lib/reps/hidden-store";
import { repLists, repTable, type RepAccount, type RepLocation, type RepSnapshot } from "@/lib/reps/model";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const CHAIN = "00000000-0000-4000-8000-0000000000cc";
const ORG = "00000000-0000-4000-8000-0000000000ee";

const location = (id: string, accountId: string): RepLocation =>
  ({ id, name: id, accountId, accountName: accountId, hasParent: id !== accountId, owner: "Ann", status: "at-risk", firstOrder: "2026-01-05", lastOrder: "2026-08-01", revenue: 10, prior: 0, state: "CA", lifetime: 10, buys: { channels: ["Direct"], dsdPartners: [] }, canPods: 0, cansUnreported: false, runRate: null, runRateTooEarly: false });
const account = (id: string, locations: number): RepAccount =>
  ({ id, name: id, owner: "Ann", status: "at-risk", locations, lastOrder: "2026-08-01", lastContact: null, revenue: 10, prior: 0, buys: { channels: ["Direct"], dsdPartners: [] }, canPods: 0, cansUnreported: false, runRate: null, runRateTooEarly: false });
const snapshot: RepSnapshot = {
  today: "2026-12-21",
  asOf: "2026-12-21",
  // A stands alone. The chain orders itself and has B under it.
  locations: [location(A, A), location(B, CHAIN), location(CHAIN, CHAIN)],
  accounts: [account(A, 1), account(CHAIN, 2)],
  pods: [{ owner: "Ann", kind: "can", gained: 3, lost: 1 }],
  activities: [{ owner: "Ann", count: 4 }],
};
const overdue = snapshot.locations.map((row) => ({ ...row, times: 2 })) as unknown as ReorderRow[];

const lists = (hides: { kind: HideKind; id: string }[]) => {
  const { shown, hidden } = splitHidden(snapshot, overdue, hides);
  const view = repLists(shown.snapshot, shown.overdue, "Ann");
  return {
    ids: { overdue: view.overdue.map((r) => r.id), risk: view.atRisk.map((r) => r.id), newest: view.newest.map((r) => r.id), contact: view.noContact.map((r) => r.id) },
    hidden: repTable(hidden.snapshot, hidden.overdue, "2026-01-01").total,
  };
};

describe("hiding on My Accounts", () => {
  it("leaves everything in place with no hides", () => {
    const { ids, hidden } = lists([]);
    assert.equal(ids.overdue.length, 3);
    assert.equal(ids.contact.length, 2);
    assert.equal(hidden.overdue, 0);
  });

  it("takes a hidden location off every location list, and off the account list when it stands alone", () => {
    const { ids, hidden } = lists([{ kind: "location", id: A }]);
    for (const list of [ids.overdue, ids.risk, ids.newest]) assert.ok(!list.includes(A) && list.length === 2);
    assert.deepEqual(ids.contact, [CHAIN]);
    assert.equal(hidden.overdue, 1);
    assert.equal(hidden.newLocations, 1);
  });

  it("hides only the parent's own location, not the chain, when the parent is hidden as a location", () => {
    const { ids } = lists([{ kind: "location", id: CHAIN }]);
    assert.deepEqual(ids.overdue.sort(), [A, B]);
    assert.ok(ids.contact.includes(CHAIN));
  });

  it("hides an account with all its locations", () => {
    const { ids, hidden } = lists([{ kind: "account", id: CHAIN }]);
    assert.deepEqual(ids.overdue, [A]);
    assert.deepEqual(ids.contact, [A]);
    assert.equal(hidden.overdue, 2);
  });

  it("keeps a chain's full numbers in Top accounts when only one of its locations is hidden", () => {
    const { top, left } = splitTop(snapshot, "Ann", [{ kind: "location", id: B }]);
    assert.equal(top.accounts.find((row) => row.id === CHAIN)?.revenue, 20);
    assert.ok(!top.locations.some((row) => row.id === B));
    assert.deepEqual(left, { locations: 1, accounts: 0 });
    assert.deepEqual(splitTop(snapshot, "Ann", [{ kind: "account", id: CHAIN }]).left, { locations: 2, accounts: 1 });
    assert.deepEqual(splitTop(snapshot, "Ann", [{ kind: "location", id: A }]).left, { locations: 1, accounts: 1 });
  });

  it("keeps an account hidden after it gets a parent", () => {
    // B was hidden as an account of its own, then moved under the chain.
    const { shown } = splitHidden(snapshot, overdue, [{ kind: "account", id: B, members: [B] }]);
    assert.deepEqual(shown.overdue.map((row) => row.id), [A, CHAIN]);
  });

  it("does not change the shared snapshot or the POD and activity numbers", () => {
    const before = JSON.stringify(snapshot);
    const { shown, hidden } = splitHidden(snapshot, overdue, [{ kind: "location", id: A }]);
    assert.equal(JSON.stringify(snapshot), before);
    assert.deepEqual(shown.snapshot.pods, snapshot.pods);
    assert.deepEqual(hidden.snapshot.pods, []);
    assert.deepEqual(hidden.snapshot.activities, []);
  });

  it("ends when a paid order is dated after the day it was hidden", () => {
    assert.equal(isStillHidden({ hiddenOn: "2026-12-10", newestOrder: null, addedSince: false }), true);
    assert.equal(isStillHidden({ hiddenOn: "2026-12-10", newestOrder: "2026-08-01", addedSince: false }), true);
    assert.equal(isStillHidden({ hiddenOn: "2026-12-10", newestOrder: "2026-12-10", addedSince: false }), true);
    assert.equal(isStillHidden({ hiddenOn: "2026-12-10", newestOrder: "2026-12-11", addedSince: false }), false);
  });

  it("ends a hide when a paid order is added after it, even one dated before it", () => {
    // A KEHE or DSD report that lands after the hide, for a sale dated weeks earlier.
    assert.equal(isStillHidden({ hiddenOn: "2026-12-10", newestOrder: "2026-11-20", addedSince: true }), false);
    assert.equal(isStillHidden({ hiddenOn: "2026-12-10", newestOrder: null, addedSince: true }), false);
  });

  it("cleans the reason", () => {
    assert.equal(cleanReason("  Owner   said\nnever "), "Owner said never");
    assert.equal(cleanReason("   "), null);
    assert.equal(cleanReason(7), null);
    assert.equal(cleanReason("x".repeat(500))?.length, REASON_MAX);
  });
});

/** A small stand-in for the table: it answers the three queries the store sends, using only their parameters. */
function table(orders: Record<string, string> = {}) {
  const rows = new Map<string, { email: string; kind: string; id: string; reason: string | null; hidden_on: string; hidden_at: number }>();
  /** When a paid order for each company reached ARK, on the same clock as hidden_at. */
  const arrivals: Record<string, number> = {};
  let today = "2026-12-10";
  let clock = 0;
  const run: Run = async (sql, params = []) => {
    if (/^\s*INSERT/.test(sql)) {
      const [email, kind, id, reason] = params as [string, string, string, string | null];
      rows.set(`${email}|${kind}|${id}`, { email, kind, id, reason, hidden_on: today, hidden_at: ++clock });
      return [{ company_id: id }];
    }
    if (/^\s*DELETE/.test(sql)) {
      assert.match(sql, /WHERE owner_email = \$1 AND kind = \$2 AND company_id = \$3/);
      rows.delete(params.join("|"));
      return [];
    }
    assert.match(sql, /FROM my_accounts_hidden WHERE owner_email = \$1/);
    assert.match(sql, /LEFT JOIN order_arrivals arrived ON arrived\.order_id = o\.id/);
    assert.match(sql, /arrived\.added_at > mine\.hidden_at/);
    return [...rows.values()]
      .filter((row) => row.email === params[0])
      .map(({ hidden_at, ...row }) => ({
        ...row,
        name: "Store",
        state: "CA",
        owner: "Ann",
        newest_order: orders[row.id] ?? null,
        added_since: (arrivals[row.id] ?? 0) > hidden_at,
      }));
  };
  /** A paid order for `id` reaches ARK now, dated `day` (only kept as the newest day when it is newer). */
  const arrive = (id: string, day: string) => {
    arrivals[id] = ++clock;
    if (!orders[id] || orders[id] < day) orders[id] = day;
  };
  return { run, setToday: (day: string) => (today = day), orders, arrive };
}

describe("the hidden list store", () => {
  const ann = "ann@leilo.test";
  const bo = "bo@leilo.test";

  it("hides with a reason and restores", async () => {
    const { run } = table();
    assert.deepEqual(await hideRecord(run, ann, { kind: "location", id: A, reason: " Owner said never " }), { ok: true });
    const [hidden] = await readHidden(run, ann, "2026-12-21", ORG);
    assert.equal(hidden.reason, "Owner said never");
    assert.equal(hidden.hiddenOn, "2026-12-10");
    assert.deepEqual(await restoreRecord(run, ann, { kind: "location", id: A }), { ok: true });
    assert.deepEqual(await readHidden(run, ann, "2026-12-21", ORG), []);
  });

  it("brings a record back after a new order, and hides it again when asked", async () => {
    const { run, orders, setToday } = table();
    await hideRecord(run, ann, { kind: "location", id: A, reason: "" });
    assert.equal((await readHidden(run, ann, "2026-12-21", ORG)).length, 1);
    orders[A] = "2026-12-15";
    assert.equal((await readHidden(run, ann, "2026-12-21", ORG)).length, 0);
    setToday("2026-12-16");
    await hideRecord(run, ann, { kind: "location", id: A, reason: "" });
    assert.equal((await readHidden(run, ann, "2026-12-21", ORG)).length, 1);
  });

  it("brings a record back when a late report adds an order dated before the hide", async () => {
    const { run, arrive } = table();
    arrive(A, "2026-11-02"); // already in ARK before the hide
    await hideRecord(run, ann, { kind: "location", id: A, reason: "" });
    assert.equal((await readHidden(run, ann, "2026-12-21", ORG)).length, 1, "an order already in ARK keeps it hidden");
    arrive(A, "2026-11-20"); // a KEHE report lands after the hide, dated three weeks before it
    assert.deepEqual(await readHidden(run, ann, "2026-12-21", ORG), []);
    await hideRecord(run, ann, { kind: "location", id: A, reason: "" });
    assert.equal((await readHidden(run, ann, "2026-12-21", ORG)).length, 1, "hiding again starts after that order");
  });

  it("keeps each person's hides apart", async () => {
    const { run } = table();
    await hideRecord(run, ann, { kind: "location", id: A, reason: "" });
    assert.deepEqual(await readHidden(run, bo, "2026-12-21", ORG), []);
    await restoreRecord(run, bo, { kind: "location", id: A });
    assert.equal((await readHidden(run, ann, "2026-12-21", ORG)).length, 1);
  });

  it("refuses a bad kind or id before any query", async () => {
    const run: Run = async () => assert.fail("no query should run");
    for (const input of [{ kind: "rep", id: A }, { kind: "location", id: "1; DROP" }, { kind: "location", id: null }]) {
      assert.equal((await hideRecord(run, ann, { ...input, reason: "" })).ok, false);
      assert.equal((await restoreRecord(run, ann, input)).ok, false);
    }
  });
});

describe("the hidden count", () => {
  it("names what it counts", () => {
    const of = (...kinds: HideKind[]) => kinds.map((kind) => ({ kind }));
    assert.equal(hiddenCountLabel(of()), "0 locations");
    assert.equal(hiddenCountLabel(of("location")), "1 location");
    assert.equal(hiddenCountLabel(of("account")), "1 account");
    assert.equal(hiddenCountLabel(of("location", "location", "account")), "2 locations, 1 account");
    assert.equal(hiddenCountLabel(of("account", "account"), (n) => `#${n}`), "#2 accounts");
  });
});
