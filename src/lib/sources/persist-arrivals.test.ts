import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stampArrivals } from "@/lib/sources/persist";

/** Records every query the sync sends, or fails each one. */
function stub(fail = false) {
  const calls: { text: string; params: unknown[] }[] = [];
  const sql = {
    query: async (text: string, params: unknown[] = []) => {
      calls.push({ text, params });
      if (fail) throw new Error("lost connection");
      return [];
    },
  } as unknown as Parameters<typeof stampArrivals>[0];
  return { sql, calls };
}

describe("order arrival times", () => {
  it("stamps only the orders the upsert inserted", async () => {
    const { sql, calls } = stub();
    await stampArrivals(sql, [
      { id: "new-1", inserted: true },
      { id: "old-1", inserted: false },
      { id: "new-2", inserted: true },
    ]);
    assert.equal(calls.length, 1);
    assert.match(calls[0].text, /INSERT INTO order_arrivals \(order_id\)/);
    assert.match(calls[0].text, /ON CONFLICT \(order_id\) DO NOTHING/, "a re-synced order keeps its first time");
    assert.deepEqual(calls[0].params, [["new-1", "new-2"]]);
  });

  it("sends nothing when every order was already in ARK", async () => {
    const { sql, calls } = stub();
    await stampArrivals(sql, [{ id: "old-1", inserted: false }]);
    await stampArrivals(sql, []);
    assert.equal(calls.length, 0);
  });

  it("never fails the sync when the stamp cannot be saved", async () => {
    const { sql, calls } = stub(true);
    const logged = console.error;
    console.error = () => {};
    try {
      await stampArrivals(sql, [{ id: "new-1", inserted: true }]);
    } finally {
      console.error = logged;
    }
    assert.equal(calls.length, 1);
  });
});
