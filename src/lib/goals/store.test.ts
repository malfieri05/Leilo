import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Sql } from "@/lib/db";
import { changedSince, editGoals, reverseChange, sameValue } from "@/lib/goals/store";

/** One goal and its log, with someone else's edit landing just before the first save. */
function fakeDatabase(other: number) {
  const goal = { id: "g", name: "Direct", quarter_targets: [0, 0, 0, 0] as number[] };
  let version = 1;
  let saves = 0;
  const answer = (query: string, values: unknown[]) => {
    if (query.includes("AS version")) return [{ version: String(version) }];
    if (query.includes("to_jsonb")) return [{ row: { ...goal } }];
    if (query.includes("FROM goals WHERE")) return [{ ...goal, type: "sum", unit: "usd" }];
    if (query.startsWith("UPDATE goals")) Object.assign(goal, JSON.parse(String(values[0])));
    if (query.includes("INSERT INTO goal_log")) return [{ log_id: String((version += 1)) }];
    return [];
  };
  type Statement = { query: string; values: unknown[]; then: (done: (rows: unknown) => void) => void };
  const statement = (query: string, values: unknown[]): Statement => ({ query, values, then: (done) => done(answer(query, values)) });
  const sql = Object.assign((parts: TemplateStringsArray, ...values: unknown[]) => statement(parts.join("?").trim(), values), {
    query: (query: string, values: unknown[]) => statement(query, values),
    transaction: async (statements: Statement[]) => {
      saves += 1;
      if (saves <= other) {
        goal.quarter_targets = [0, 20, 0, 0];
        version += 1;
      }
      const guard = statements.find((item) => item.query.includes("1 / (CASE"));
      if (String(guard?.values[0]) !== String(version)) throw Object.assign(new Error("division by zero"), { code: "22012" });
      return statements.map((item) => answer(item.query, item.values));
    },
  });
  return { sql: sql as unknown as Sql, goal, saves: () => saves };
}

const firstQuarter = (sql: Sql) =>
  editGoals(sql, "org", "a@example.com", (plan) => ({
    action: "goal",
    summary: "Q1",
    edits: [{ table: "goals", key: { id: "g" }, set: { quarter_targets: [10, ...plan.goals[0].quarterTargets!.slice(1)] } }],
  }));

describe("saving goals", () => {
  it("keeps both of two quarters saved at the same moment", async () => {
    const { sql, goal, saves } = fakeDatabase(1);
    const { logId } = await firstQuarter(sql);
    assert.deepEqual(goal.quarter_targets, [10, 20, 0, 0]);
    assert.equal(saves(), 2);
    assert.ok(logId);
  });

  it("gives up with a plain message when others keep getting in first", async () => {
    await assert.rejects(firstQuarter(fakeDatabase(99).sql), /Someone else is changing the goals/);
  });

  it("knows when a row was changed again", () => {
    const change = { table: "goals" as const, key: { id: "g" }, before: { baseline: 1 }, after: { baseline: 5 } };
    assert.equal(changedSince(change, { baseline: "5" }), false);
    assert.equal(changedSince(change, { baseline: 6 }), true);
    assert.equal(changedSince(change, null), true);
    assert.equal(sameValue("5", "5.0"), false);
    assert.deepEqual(reverseChange(change, "now"), { after: { baseline: 1 }, adding: false });
  });
});
