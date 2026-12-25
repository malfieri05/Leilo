import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { doorPopupHtml } from "@/components/door-detail-card";
import type { Sql } from "@/lib/db";
import { toDoor } from "@/lib/retailer-map";
import { syncSelfDistribution } from "@/lib/sources/self-distribution";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function fakeSql() {
  const saved: unknown[][] = [];
  const sql = { query: (_text: string, params: unknown[]) => (saved.push(params), Promise.resolve([])) };
  return { sql: sql as unknown as Sql, saved };
}
const answer = (pages: { status?: number; body: unknown }[]) => {
  const asked: Record<string, unknown>[] = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    const page = pages[asked.length - 1];
    return new Response(JSON.stringify(page.body), { status: page.status ?? 200 });
  }) as unknown as typeof fetch;
  return asked;
};

describe("Self-Distribution sync", () => {
  it("saves every marked company, across pages", async () => {
    const asked = answer([{ body: { results: [{ id: "1" }], paging: { next: { after: "100" } } } }, { body: { results: [{ id: "2" }] } }]);
    const { sql, saved } = fakeSql();
    assert.equal(await syncSelfDistribution(sql, "org", "token"), 2);
    assert.equal(asked[1].after, "100");
    assert.deepEqual(saved, [["org", ["1", "2"]]]);
  });

  it("changes nothing when HubSpot does not answer in full", async () => {
    const { sql, saved } = fakeSql();
    answer([{ body: { results: [{ id: "1" }], paging: { next: { after: "100" } } } }, { status: 500, body: {} }]);
    await assert.rejects(syncSelfDistribution(sql, "org", "token"));
    answer([{ body: {} }]);
    await assert.rejects(syncSelfDistribution(sql, "org", "token"));
    assert.deepEqual(saved, []);
  });
});

describe("self-distribution stores on the Retailer Map", () => {
  const row = { id: "s", name: "Ra Shop – Slidell", address: "758 E I-10 Service Rd", state: "LA", status: "mature", last_order: "2026-11-24", period_revenue: 0 };

  it("say that the last order is the chain's, and show no revenue of their own", () => {
    const door = toDoor({ ...row, self_distribution: true }, new Map());
    assert.equal(door.customerType, "mature");
    assert.equal(door.commerce, null);
    const html = doorPopupHtml(door);
    assert.match(html, /Chain’s last order Nov 24, 2026/);
    assert.match(html, /supplies its own stores/);
  });

  it("leave every other location as it was", () => {
    const door = toDoor({ ...row, self_distribution: false }, new Map());
    assert.equal("selfDistribution" in door, false);
    assert.match(doorPopupHtml(door), />Last order Nov 24, 2026/);
  });
});
