import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SUM_TOLERANCE } from "@/config/goals";
import { SEED_GOALS, SEED_SECTIONS, seedId, seedRows } from "@/lib/goals/seed";

const goal = (key: string) => SEED_GOALS.find((item) => item.key === key)!;
const total = (parent: string, grouping: string) =>
  SEED_GOALS.filter((item) => item.parents?.some(([to, name]) => to === parent && name === grouping)).reduce((sum, item) => sum + (item.goal ?? 0), 0);

describe("goal seed", () => {
  it("only points at sections and goals that exist, once each", () => {
    const sections = new Set(SEED_SECTIONS.map((item) => item.key));
    const goals = new Set(SEED_GOALS.map((item) => item.key));
    assert.equal(sections.size, SEED_SECTIONS.length);
    assert.equal(goals.size, SEED_GOALS.length);
    for (const item of SEED_SECTIONS) if (item.parent) assert.ok(sections.has(item.parent), item.parent);
    for (const item of SEED_GOALS) {
      assert.equal(new Set(item.in).size, item.in.length, item.key);
      for (const key of item.in) assert.ok(sections.has(key), `${item.key} in ${key}`);
      for (const [parent] of item.parents ?? []) assert.ok(goals.has(parent), `${item.key} under ${parent}`);
    }
  });

  it("nests sections one level", () => {
    const parents = new Map(SEED_SECTIONS.map((item) => [item.key, item.parent]));
    for (const item of SEED_SECTIONS) if (item.parent) assert.equal(parents.get(item.parent), undefined, item.key);
  });

  it("shows a territory goal on Overall and on its territory's view, as one goal", () => {
    for (const key of ["market-north-carolina", "abs-norcal", "retail-raleys", "dsd-empire", "retail-fresh-market"]) {
      const views = new Set(goal(key).in.map((section) => section.split("/")[0]));
      assert.ok(views.has("overall") && views.has(goal(key).territory!), key);
    }
    const rows = seedRows();
    const placed = rows.placements.filter((row) => row.goal_id === seedId("market-north-carolina"));
    assert.equal(placed.length, 2);
    assert.equal(rows.goals.filter((row) => row.id === placed[0].goal_id).length, 1);
  });

  it("adds up as the doc does, and keeps the one gap it has", () => {
    const near = (value: number, want: number) => assert.ok(Math.abs(value - want) <= want * SUM_TOLERANCE, `${value} vs ${want}`);
    near(total("rev-all", "Channels"), 6_000_000);
    near(total("rev-all", "Territories"), 6_000_000);
    for (const territory of ["nationwide", "southeast", "california"]) {
      assert.equal(total(`rev-${territory}`, "Channels"), goal(`rev-${territory}`).goal);
      near(total(`rev-dsd-${territory}`, "Distributors"), goal(`rev-dsd-${territory}`).goal!);
    }
    assert.equal(total("customers-all", "Territories"), 3_705);
    assert.equal(total("pods-all", "Territories"), 11_050);
    assert.equal(total("rev-direct", "Direct sources"), 1_950_000);
    assert.equal(goal("rev-direct").goal, 1_950_000);
    assert.equal(total("rev-dsd-southeast", "Distributors") - goal("rev-dsd-southeast").goal!, 500);
  });

  it("has Zak's quarters adding up by goal and by channel", () => {
    const channels = ["direct", "kehe", "dsd", "unfi"].map((channel) => goal(`rev-${channel}-southeast`));
    const all = goal("rev-southeast");
    for (const item of [...channels, all]) assert.equal(item.quarters!.reduce((sum, value) => sum + value, 0), item.goal, item.key);
    for (let quarter = 0; quarter < 4; quarter += 1) {
      assert.equal(channels.reduce((sum, item) => sum + item.quarters![quarter], 0), all.quarters![quarter]);
    }
    assert.equal(all.goal, 1_578_000);
    assert.equal(goal("rev-california").goal, 1_446_000);
  });
});

describe("seed statements", () => {
  it("only insert, never overwrite or remove, so a later deploy leaves edited, archived and deleted goals alone", async () => {
    const { goalSeedStatements } = await import("@/lib/goals/schema");
    const statements = goalSeedStatements();
    assert.ok(statements.length > 0);
    for (const statement of statements) {
      assert.match(statement, /ON CONFLICT[^]*DO NOTHING/);
      assert.doesNotMatch(statement, /DO UPDATE|\bUPDATE\s+goal|\bDELETE\b|\bTRUNCATE\b/i);
    }
  });
});

describe("plan check in the seed", () => {
  it("has customers × revenue per customer within 1% of total revenue", async () => {
    const { planCheck } = await import("@/lib/goals/evaluate");
    const find = (key: string) => SEED_GOALS.find((item) => item.key === key)!;
    const check = planCheck(find("customers-all").goal!, find("rev-per-customer").goal!, find("rev-all").goal!)!;
    assert.equal(check.status, "match");
    assert.equal(find("avg-rev").name, "Avg store run rate");
    assert.equal(find("avg-rev").growth, 0.08);
    // The new goal sits right before the run rate, with the established line after it.
    const order = SEED_GOALS.filter((item) => item.in.includes("overall/company-customers")).map((item) => item.key);
    assert.deepEqual(order.slice(-3), ["rev-per-customer", "avg-rev", "avg-rev-established"]);
  });
});
