import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { readOwners } from "@/lib/activity/hubspot-read";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const page = (ids: string[], after?: string) =>
  new Response(JSON.stringify({ results: ids.map((id) => ({ id, firstName: `Rep ${id}` })), paging: after ? { next: { after } } : undefined }), {
    status: 200,
  });

describe("HubSpot owner list for the saved copy", () => {
  it("fails when a later page fails, so a partial list never replaces the saved owners", async () => {
    const answers = [page(["1", "2"], "next"), new Response("{}", { status: 502 })];
    globalThis.fetch = (async () => answers.shift()!) as typeof fetch;
    await assert.rejects(readOwners("test-token"), /page 2 answered 502/);
  });

  it("returns every owner when every page loads", async () => {
    const answers = [page(["3"], "next"), page(["4"])];
    globalThis.fetch = (async () => answers.shift()!) as typeof fetch;
    const owners = await readOwners("test-token");
    assert.deepEqual(owners.map((owner) => owner.id), ["3", "4"]);
  });
});
