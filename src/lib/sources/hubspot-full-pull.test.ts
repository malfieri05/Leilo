import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { HubSpotSearchFilter } from "@/lib/sources/hubspot-order-map";

/**
 * The full pull and the incremental sync read the same small HubSpot and must save the same orders. Both hand their
 * orders to `persistBundle`, which flags possible duplicates, so equal orders mean equal flags.
 */
const STORE = "florida-leilo.myshopify.com";
const COMPANY = { id: "77", properties: { name: "Kava Daddy", industry_type: "Kava Bars" } };
const order = (id: string, name: string, properties: Record<string, string> = {}) => ({
  id,
  properties: {
    hs_order_name: name,
    hs_external_order_id: `shopify-${id}`,
    hs_total_price: "265.92",
    hs_source_store: STORE,
    hs_external_created_date: "2022-07-21T22:50:49Z",
    fulfilled_date: "2022-07-27",
    hs_tags: "Florida,  ParcelDelivery",
    ...properties,
  },
});
const ORDERS = [
  order("1", "#FL-1056"),
  order("2", "#FL-1061"),
  order("3", "A930774", { hs_external_created_date: "2023-08-16T20:45:26Z", hs_tags: "airgoods,  stack", fulfilled_date: "2023-08-20" }),
  order("4", "#B-1064", { hs_external_created_date: "2022-07-31T10:00:00Z", fulfilled_date: "2022-07-29" }),
  order("5", "#B-4015", { hs_external_created_date: "2023-09-01T10:00:00Z", hs_tags: "airgoods", fulfilled_date: "2023-09-05" }),
  // Found by the wide searches, and not old Direct orders.
  order("6", "#FL-9999", { hs_external_created_date: "2026-01-05T10:00:00Z" }),
  order("7", "X123456", { hs_external_created_date: "2023-08-16T20:45:26Z", hs_tags: "airgoods" }),
];

function matches(row: (typeof ORDERS)[number], filter: HubSpotSearchFilter) {
  const value = (row.properties as Record<string, string>)[filter.propertyName] ?? "";
  if (filter.propertyName === "hs_object_id") return Number(row.id) > Number(filter.value);
  if (filter.operator === "GTE") return Date.parse(value) >= Number(filter.value);
  if (filter.operator === "LT") return Date.parse(value) < Number(filter.value);
  if (filter.operator === "EQ") return value === filter.value;
  return value.toLowerCase().includes(String(filter.value).toLowerCase());
}

function reply(url: string, body: Record<string, unknown> | null) {
  const inputs = ((body?.inputs as { id: string }[]) ?? []).map((input) => input.id);
  if (url.endsWith("/orders/search")) {
    const filters = (body?.filterGroups as { filters: HubSpotSearchFilter[] }[]).flatMap((group) => group.filters);
    const results = ORDERS.filter((row) => filters.every((filter) => matches(row, filter)));
    return { results, total: results.length };
  }
  if (url.includes("/orders/companies/batch/read")) {
    return { results: inputs.map((id) => ({ from: { id }, to: [{ toObjectId: COMPANY.id, id: COMPANY.id }] })) };
  }
  if (/\/companies(\/batch\/read|\?|$)/.test(url)) return { results: [COMPANY] };
  return { results: [] };
}

describe("full pull and incremental sync", () => {
  const realFetch = globalThis.fetch;
  const saved = { token: process.env.HUBSPOT_ACCESS_TOKEN, delay: process.env.HUBSPOT_ORDER_SEARCH_DELAY_MS };
  before(() => {
    process.env.HUBSPOT_ACCESS_TOKEN = "test";
    process.env.HUBSPOT_ORDER_SEARCH_DELAY_MS = "0";
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      return new Response(JSON.stringify(reply(String(input), body)), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
  });
  after(() => {
    globalThis.fetch = realFetch;
    for (const [key, value] of [["HUBSPOT_ACCESS_TOKEN", saved.token], ["HUBSPOT_ORDER_SEARCH_DELAY_MS", saved.delay]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("save the same orders, with the same old-order marks and the same flags", async () => {
    const { fetchHubSpotStreamPage, pullHubSpot } = await import("@/lib/sources/connectors/hubspot");
    const { planHold } = await import("@/lib/sources/old-order-duplicates");
    const { initialHubSpotSyncState } = await import("@/lib/sources/hubspot-sync-cursor");

    const full = (await pullHubSpot()).orders;
    const incremental = [];
    for (const [lane, stream] of [["orders", "orders_b"], ["old_direct", "orders_fl"], ["old_direct", "orders_airgoods"]] as const) {
      const page = await fetchHubSpotStreamPage("test", { ...initialHubSpotSyncState(lane), stream }, Date.now() + 10_000, [], true);
      incremental.push(...page.orders);
    }
    const byId = (rows: typeof full) => [...rows].sort((a, b) => (a.externalId < b.externalId ? -1 : 1));
    assert.deepEqual(byId(full), byId(incremental));

    const old = byId(full).filter((row) => row.oldDirect).map((row) => row.hubspotOrderName);
    assert.deepEqual(old, ["#FL-1056", "#FL-1061", "A930774"]);
    assert.equal(full.length, 5, "the look-alikes are left out");
    assert.ok(full.every((row) => row.orderingMethod === "Direct" && row.accountExternalId === "77"));

    const flags = (rows: typeof full) =>
      planHold({ drafts: rows, savedOld: [], savedB: [], flags: [] }).flags.map((flag) => [flag.externalId, flag.matchExternalId]);
    assert.deepEqual(flags(full), [["shopify-1", "shopify-4"]]);
    assert.deepEqual(flags(incremental), flags(full));
  });
});
