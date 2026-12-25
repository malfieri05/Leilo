import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanText, entryInput, goalPatch, makesLoop, movedBefore } from "@/lib/goals/edit";
import { changedSince, reverseChange, sameValue } from "@/lib/goals/store";

const isMetric = (id: string) => id === "rev:all:all";

describe("goal edits", () => {
  it("saves only known fields, with their columns", () => {
    assert.deepEqual(goalPatch({ goalValue: 5, goalGrowth: null }, isMetric), { set: { goal_value: 5, goal_growth: null }, words: ["goal"] });
    assert.deepEqual(goalPatch({ name: "  New  ", metric: "rev:all:all" }, isMetric).set, { name: "New", metric: "rev:all:all" });
    for (const bad of [{ id: "x" }, { deleted_at: null }, { constructor: 1 }, {}, null, { name: " " }, { type: "x" }, { unit: "eur" }, { metric: "nope" }, { goalValue: "5" }, { goalValue: NaN }, { quarterTargets: [1, 2, 3] }, { quarterTargets: [1, 2, 3, -4] }, { done: "yes" }, { doneOn: "2027-02-30" }, { territory: "mars" }, { notes: "x".repeat(601) }]) {
      assert.throws(() => goalPatch(bad, isMetric), JSON.stringify(bad));
    }
  });

  it("checks manual entries", () => {
    assert.deepEqual(entryInput(0.12, "2027-02-28", " Feb close ", "2027-03-05"), { value: 0.12, on: "2027-02-28", note: "Feb close" });
    assert.throws(() => entryInput(0.12, "2027-04-01", "", "2027-03-05"));
    assert.throws(() => entryInput("12", "2027-02-28", "", "2027-03-05"));
    assert.equal(cleanText("   ", 5), null);
  });

  it("refuses a goal that would add up into itself", () => {
    const parents = [{ goalId: "b", parentId: "a", grouping: "x" }, { goalId: "c", parentId: "b", grouping: "x" }];
    assert.equal(makesLoop({ parents }, "a", "c"), true);
    assert.equal(makesLoop({ parents }, "a", "a"), true);
    assert.equal(makesLoop({ parents }, "c", "a"), false);
  });

  it("reorders", () => {
    assert.deepEqual(movedBefore(["a", "b", "c"], "c", "a"), ["c", "a", "b"]);
    assert.deepEqual(movedBefore(["a", "b", "c"], "a", null), ["b", "c", "a"]);
    assert.deepEqual(movedBefore(["a", "b"], "z", "b"), ["a", "z", "b"]);
  });
});

describe("undo", () => {
  const key = { id: "1" };
  it("puts old values back, and brings back what was removed", () => {
    assert.deepEqual(reverseChange({ table: "goals", key, before: { name: "Old" }, after: { name: "New" } }, "now"), { after: { name: "Old" }, adding: false });
    assert.deepEqual(reverseChange({ table: "goal_parents", key, before: { grouping: "x" }, after: null }, "now"), { after: { grouping: "x" }, adding: true });
  });
  it("marks added goals deleted, and removes added links", () => {
    assert.deepEqual(reverseChange({ table: "goals", key, before: null, after: { name: "New" } }, "now"), { after: { deleted_at: "now" }, adding: false });
    assert.deepEqual(reverseChange({ table: "goal_placements", key, before: null, after: { position: 1 } }, "now"), { after: null, adding: false });
  });
  it("compares saved values whatever their type", () => {
    assert.ok(sameValue(5, "5"));
    assert.ok(sameValue("0.150", 0.15));
    assert.ok(sameValue("2027-01-01T00:00:00+00:00", "2027-01-01T00:00:00.000Z"));
    assert.ok(sameValue(null, undefined));
    assert.ok(!sameValue("", 0) && !sameValue(false, null) && !sameValue([1], [2]));
  });
});

describe("changedSince", () => {
  it("sees edits made over a change, but not edits to other fields", () => {
    const change = { table: "goals" as const, key: { id: "1" }, before: { name: "Old" }, after: { name: "New" } };
    assert.equal(changedSince(change, { id: "1", name: "New", notes: "later" }), false);
    assert.equal(changedSince(change, { id: "1", name: "Newer" }), true);
    assert.equal(changedSince(change, null), true);
    assert.equal(changedSince({ ...change, after: null }, null), false);
    assert.ok(!sameValue("5", "5.0"));
  });
});
