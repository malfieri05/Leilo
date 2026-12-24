import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HubSpotStreamPage } from "@/lib/sources/connectors/hubspot";
import { laneFromLegacy, type HubSpotLane, type HubSpotSyncState } from "@/lib/sources/hubspot-sync-cursor";
import { CONTACTS_BUDGET_MS, runHubSpotLanes } from "@/lib/sources/hubspot-sync-lanes";

const T0 = Date.parse("2026-12-21T17:00:00Z");
const ready = (lane: HubSpotLane): HubSpotSyncState =>
  laneFromLegacy(lane, { mode: "incremental", stream: "companies", lastObjectId: "0", watermark: "2026-12-21T11:00:00.000Z" });

/** A fake HubSpot: `pages` is how many pages a stream has, `secs` how long each takes. */
function sync(options: {
  saved?: Partial<Record<HubSpotLane, HubSpotSyncState>>;
  pages?: Partial<Record<string, number>>;
  secs?: Partial<Record<string, number>>;
  fail?: string;
  at?: number;
}) {
  let clock = options.at ?? T0;
  const saved: Partial<Record<HubSpotLane, HubSpotSyncState>> = { ...options.saved };
  const log: string[] = [];
  const run = runHubSpotLanes({
    now: () => clock,
    load: async (lane) => saved[lane] ?? ready(lane),
    fetch: async (state) => {
      if (options.fail === state.stream) throw new Error("HubSpot said no");
      clock += (options.secs?.[state.stream] ?? 1) * 1000;
      const page = Number(state.lastObjectId.replace("unfi:", "")) + 1;
      log.push(`${state.stream}:${page}`);
      return {
        accounts: [], orders: state.lane === "orders" ? [{} as never] : [], hubspotContacts: [], hubspotTickets: [],
        hubspotTicketPipelines: [], exhausted: page >= (options.pages?.[state.stream] ?? 1), lastObjectId: String(page),
      } satisfies HubSpotStreamPage;
    },
    save: async () => {},
    saveState: async (state) => void (saved[state.lane] = state),
    derive: async () => void log.push("derive"),
  });
  return { run, saved, log };
}

describe("HubSpot sync lanes", () => {
  it("keeps reading contact pages until they are done", async () => {
    const { run, log, saved } = sync({ pages: { contacts: 20 } });
    const result = await run;
    assert.equal(log.filter((entry) => entry.startsWith("contacts")).length, 20);
    assert.equal(result.continue, false);
    assert.match(result.message, /^HubSpot incremental OK/);
    assert.equal(saved.contacts?.watermark, saved.contacts && new Date(T0 + 11_000 - 600_000).toISOString());
  });

  it("reads orders first and rebuilds the tables before contacts", async () => {
    const { run, log } = sync({});
    await run;
    assert.equal(log[0], "orders_b:1");
    assert.ok(log.indexOf("orders_faire:1") < log.indexOf("companies:1"));
    assert.ok(log.indexOf("derive") < log.indexOf("contacts:1"));
  });

  it("stops contacts in time, then the next sync reads new orders before carrying on", async () => {
    const slow = { pages: { contacts: 10 }, secs: { contacts: 60 } };
    const first = sync(slow);
    const one = await first.run;
    assert.equal(one.continue, true);
    assert.match(one.message, /^HubSpot orders OK through .* contacts \(cursor 4\) carries on/);
    const second = sync({ ...slow, saved: first.saved, at: T0 + 6 * 3_600_000 });
    await second.run;
    assert.equal(second.log[0], "orders_b:1");
    assert.equal(second.log.find((entry) => entry.startsWith("contacts")), "contacts:5");
    assert.ok(CONTACTS_BUDGET_MS < 300_000);
  });

  it("finishes orders left over from the last sync, then reads the newest ones too", async () => {
    const paused: HubSpotSyncState = { ...ready("orders"), stream: "orders_k", lastObjectId: "1", startedAt: "2026-12-21T11:00:00.000Z" };
    const { run, log, saved } = sync({ saved: { orders: paused }, pages: { orders_k: 2 } });
    await run;
    assert.equal(log[0], "orders_k:2");
    assert.ok(log.indexOf("orders_b:1") > 0);
    assert.ok(Date.parse(saved.orders!.watermark!) > Date.parse("2026-12-21T16:00:00Z"));
  });

  it("reads the old Direct orders after companies and tickets, and before the tables are rebuilt", async () => {
    const { run, log, saved } = sync({});
    await run;
    assert.ok(log.indexOf("tickets:1") < log.indexOf("orders_fl:1"));
    assert.ok(log.indexOf("orders_airgoods:1") < log.indexOf("derive"));
    assert.equal(saved.old_direct?.mode, "incremental");
    const failed = sync({ fail: "orders_airgoods" });
    await assert.rejects(failed.run, /HubSpot said no/);
    assert.equal(failed.saved.records?.mode, "incremental");
    assert.equal(failed.saved.old_direct?.stream, "orders_airgoods");
    assert.ok(failed.log.includes("derive"));
  });

  it("keeps saved orders when a later record type fails", async () => {
    const { run, log, saved } = sync({ fail: "tickets" });
    await assert.rejects(run, /HubSpot said no/);
    assert.equal(saved.orders?.startedAt, null);
    assert.equal(saved.records?.stream, "tickets");
    assert.ok(log.includes("derive"));
  });

  it("carries on from the old single cursor without a full read", () => {
    const old = { mode: "incremental", stream: "contacts", lastObjectId: "33029090074", watermark: "2026-12-20T20:55:47.660Z" };
    const contacts = laneFromLegacy("contacts", old);
    assert.equal(contacts.lastObjectId, "33029090074");
    assert.equal(contacts.startedAt, old.watermark);
    const orders = laneFromLegacy("orders", old);
    assert.equal(orders.stream, "orders_b");
    assert.equal(orders.mode, "incremental");
    assert.equal(orders.watermark, "2026-12-19T20:55:47.660Z");
    assert.equal(laneFromLegacy("orders", null).mode, "backfill");
  });
});
