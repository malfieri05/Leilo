import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateGoals, sumCheck } from "@/lib/goals/evaluate";
import type { GoalFacts, LevelFacts, RevenueFact } from "@/lib/goals/facts";
import { metricOption } from "@/lib/goals/metrics";
import { goalNumber, latestEntry, parseGoalInput, type Goal, type GoalEntry, type GoalPlan } from "@/lib/goals/model";
import { buildRetention } from "@/lib/goals/retention";
import { SEED_GOALS } from "@/lib/goals/seed";

const goal = (id: string, extra: Partial<Goal> = {}): Goal => ({
  id,
  name: id,
  type: "auto",
  unit: "usd",
  metric: null,
  baseline: null,
  goalValue: null,
  goalGrowth: null,
  quarterTargets: null,
  lowerIsBetter: false,
  territory: null,
  owner: null,
  notes: null,
  info: null,
  statusText: null,
  done: false,
  doneOn: null,
  archived: false,
  ...extra,
});
const plan = (goals: Goal[], extra: Partial<GoalPlan> = {}): GoalPlan => ({ sections: [], goals, placements: [], parents: [], entries: [], ...extra });
const levels = (day: string, customers: number): LevelFacts => ({
  day,
  customers: { all: customers, nationwide: customers, southeast: 0, california: 0 },
  customersFrom: "hubspot",
  customersSavedOn: null,
  pods: { all: 0, nationwide: 0, southeast: 0, california: 0 },
  avgRevenue: { all: 1000, established: 1700, locations: 10, establishedLocations: 5 },
  overdue: 110,
  day180: { locations: 10, reordered: 5, rate: 0.5 },
});
const fact = (day: string, revenue: number, extra: Partial<RevenueFact> = {}): RevenueFact => ({ day, revenue, channel: "Direct", territory: "nationwide", source: "wholesale", company: null, state: null, ...extra });
const facts = (today: string, extra: Partial<GoalFacts> = {}): GoalFacts => ({
  year: 2027,
  today,
  started: today >= "2027-01-01",
  revenue: [],
  products: [],
  keheFill: [],
  retailers: {},
  baseline: levels("2026-12-31", 2600),
  now: levels(today, 2700),
  yearAgo: today >= "2027-01-01" ? levels("2026-03-31", 2000) : null,
  retention: buildRetention([], {}, 2027, today),
  distributors: [],
  ...extra,
});

describe("sum checks", () => {
  it("says how far short, over, or that it matches", () => {
    assert.equal(sumCheck("Product types", [4_000_000, 1_620_000], 6_000_000, "usd").text, "Product types total $5.62M of $6.00M: $380K short");
    assert.equal(sumCheck("Direct sources", [311_000, 97_000, 1_578_000], 1_950_000, "usd").text, "Direct sources total $1.99M of $1.95M: $36K over");
    assert.equal(sumCheck("Territories", [1775, 880, 1050], 3705, "count").status, "match");
    const rounded = sumCheck("Channels", [5_999_000], 6_000_000, "usd");
    assert.equal(rounded.status, "match");
    assert.match(rounded.text, /\$1,000 under from rounding/);
  });

  it("says when goals are blank", () => {
    assert.match(sumCheck("Product types", [null, null], 6_000_000, "usd").text, /no goals set yet/);
    assert.match(sumCheck("Product types", [1_000_000, null], 6_000_000, "usd").text, /1 blank$/);
  });

  it("adds children up under both parents, and leaves archived ones out", () => {
    const goals = [goal("total", { goalValue: 300 }), goal("a", { goalValue: 100 }), goal("b", { goalValue: 200 }), goal("old", { goalValue: 999, archived: true }), goal("region", { goalValue: 150 })];
    const parents = [
      { goalId: "a", parentId: "total", grouping: "Channels" },
      { goalId: "b", parentId: "total", grouping: "Channels" },
      { goalId: "old", parentId: "total", grouping: "Channels" },
      { goalId: "a", parentId: "region", grouping: "Territories" },
    ];
    const results = evaluateGoals(plan(goals, { parents }), facts("2027-03-31"));
    assert.deepEqual(results.total.checks.map((check) => [check.label, check.status]), [["Channels", "match"]]);
    assert.equal(results.region.checks[0].difference, -50);
  });

  it("checks quarterly targets against the year", () => {
    const results = evaluateGoals(plan([goal("se", { metric: "rev:all:southeast", goalValue: 1000, quarterTargets: [100, 200, 300, 300] })]), facts("2027-03-31"));
    assert.equal(results.se.checks[0].text, "Quarterly targets total $900 of $1,000: $100 short");
  });
});

describe("goal numbers", () => {
  const everyMonth = Array.from({ length: 12 }, (_, index) => fact(`2026-${String(index + 1).padStart(2, "0")}-10`, 100));

  it("compares with the same dates of 2026 and paces against the ramp", () => {
    const revenue = [...everyMonth, fact("2027-01-05", 150), fact("2027-03-31", 200), fact("2027-04-20", 999)];
    const result = evaluateGoals(plan([goal("g", { metric: "rev:direct:all", goalValue: 1800 })]), facts("2027-03-31", { revenue })).g;
    assert.equal(result.baseline, 1200);
    assert.equal(result.now, 350);
    assert.equal(result.lastSame, 300);
    assert.equal(Math.round(result.growth! * 100), 17);
    assert.equal(result.goalGrowth, 0.5);
    assert.ok(result.expected! > 375 && result.expected! < 450);
    assert.equal(result.status, "behind");
    assert.deepEqual(result.quarters!.map((quarter) => quarter.now), [350, null, null, null]);
  });

  it("waits for Jan 1 and marks 2026 as not final", () => {
    const result = evaluateGoals(plan([goal("g", { metric: "rev:direct:all", goalValue: 1800 })]), facts("2026-12-25", { revenue: everyMonth })).g;
    assert.deepEqual([result.status, result.now, result.baselineFinal, result.baseline], ["not-started", null, false, 1200]);
  });

  it("paces the Southeast on its quarterly targets", () => {
    const revenue = [fact("2027-02-01", 110, { territory: "southeast" })];
    const result = evaluateGoals(plan([goal("g", { metric: "rev:all:southeast", goalValue: 400, quarterTargets: [100, 100, 100, 100] })]), facts("2027-03-31", { revenue })).g;
    assert.equal(result.expected, 100);
    assert.equal(result.status, "ahead");
    assert.equal(result.quarters![0].status, "ahead");
    assert.equal(result.quarters![1].status, null);
  });

  it("reads a goal below its start as better when lower", () => {
    const results = evaluateGoals(plan([goal("o", { metric: "direct:overdue", unit: "count", goalValue: 50, lowerIsBetter: true }), goal("c", { metric: "customers:all", unit: "count", goalValue: 3705 })]), facts("2027-12-31"));
    assert.equal(results.o.status, "behind");
    assert.equal(Math.round(results.o.progress! * 100), 45);
    assert.equal(Math.round(results.c.growth! * 100), 35);
  });

  it("counts each DSD order under one goal", () => {
    const dsd = (company: string, state: string, revenue: number) => fact("2026-05-01", revenue, { channel: "DSD", source: null, territory: "southeast", company, state });
    const revenue = [dsd("1", "GA", 10), dsd("1", "TN", 20), dsd("2", "FL", 40)];
    const goals = [goal("empire", { metric: "dsd:1" }), goal("tn", { metric: "dsd-state:TN" }), goal("rest", { metric: "dsd-rest:southeast" })];
    const results = evaluateGoals(plan(goals), facts("2026-12-25", { revenue }));
    assert.deepEqual([results.empire.baseline, results.tn.baseline, results.rest.baseline], [10, 20, 40]);
  });

  it("uses a growth goal on the baseline, and a typed baseline over ARK's", () => {
    assert.ok(Math.abs(goalNumber({ goalValue: null, goalGrowth: 0.2 }, 0.742)! - 0.8904) < 1e-9);
    const result = evaluateGoals(plan([goal("a", { metric: "avg-rev:all", goalGrowth: 0.08, baseline: 1100 })]), facts("2026-12-25")).a;
    assert.equal(Math.round(result.goal!), 1188);
    assert.equal(result.arkBaseline, 1000);
  });

  it("knows every metric the seed uses", () => {
    for (const item of SEED_GOALS) if (item.metric) assert.ok(metricOption(item.metric, { year: 2027, distributors: [] }), item.metric);
  });
});

describe("manual history", () => {
  const entry = (id: string, value: number, on: string, at = `${on}T12:00:00Z`): GoalEntry => ({ id, goalId: "e", value, on, note: null, by: "a@b.c", at });
  const manual = goal("e", { type: "manual", unit: "pct", goalValue: 0.15 });

  it("shows the newest entry by date, then by when it was typed", () => {
    const entries = [entry("1", 0.05, "2027-01-31"), entry("2", 0.09, "2027-02-28"), entry("3", 0.08, "2027-02-28", "2027-03-02T09:00:00Z")];
    assert.equal(latestEntry(entries)!.id, "3");
    const result = evaluateGoals(plan([manual], { entries }), facts("2027-03-31")).e;
    assert.equal(result.now, 0.08);
    assert.equal(result.status, "behind");
  });

  it("takes last year's final entry as the baseline, and never shows it as this year's", () => {
    const result = evaluateGoals(plan([manual], { entries: [entry("1", 0.11, "2026-12-31")] }), facts("2027-01-20")).e;
    assert.deepEqual([result.baseline, result.now], [0.11, null]);
  });
});

describe("typed numbers", () => {
  it("reads money, counts, percents and growth", () => {
    assert.deepEqual(parseGoalInput("$1.95M", "usd"), { kind: "value", value: 1_950_000 });
    assert.deepEqual(parseGoalInput("1,950,000", "usd"), { kind: "value", value: 1_950_000 });
    assert.deepEqual(parseGoalInput("15%", "pct"), { kind: "value", value: 0.15 });
    assert.deepEqual(parseGoalInput("15", "pct"), { kind: "value", value: 0.15 });
    assert.deepEqual(parseGoalInput("+20%", "usd", true), { kind: "growth", value: 0.2 });
    assert.deepEqual(parseGoalInput(" ", "usd"), { kind: "blank" });
    for (const bad of ["abc", "1,95", "5%", "1..2", "$"]) assert.equal(parseGoalInput(bad, "usd").kind, "error", bad);
  });
});

describe("revenue per customer and the plan check", () => {
  const rows = [fact("2026-02-10", 1_000_000), fact("2026-11-20", 600_000, { channel: "KEHE" }), fact("2027-03-01", 400_000)];

  it("is all revenue ÷ the year-end customer count, and the last 12 months ÷ today's count during the year", () => {
    const before = evaluateGoals(plan([goal("rpc", { metric: "rev-per-customer:all", goalValue: 1619 })]), facts("2026-12-20", { revenue: rows.slice(0, 2), now: levels("2026-12-20", 2600) }));
    assert.equal(before.rpc.baseline, 1_600_000 / 2600);
    assert.equal(before.rpc.now, null);
    assert.ok(Math.abs(before.rpc.goalGrowth! - (1619 / (1_600_000 / 2600) - 1)) < 1e-9);
    // Mar 31, 2027: Apr 1, 2026 through Mar 31, 2027 is $600K + $400K; Feb 2026 has dropped out.
    const during = evaluateGoals(plan([goal("rpc", { metric: "rev-per-customer:all", goalValue: 1619 })]), facts("2027-03-31", { revenue: rows }));
    assert.equal(during.rpc.now, 1_000_000 / 2700);
    assert.equal(during.rpc.baseline, 1_600_000 / 2600);
  });

  it("checks customers × revenue per customer against total revenue, within 1%, and follows edits", () => {
    const goals = (perCustomer: number) => [
      goal("rev", { metric: "rev:all:all", goalValue: 6_000_000 }),
      goal("cust", { metric: "customers:all", unit: "count", goalValue: 3705 }),
      goal("rpc", { metric: "rev-per-customer:all", goalValue: perCustomer }),
    ];
    const check = (perCustomer: number) => evaluateGoals(plan(goals(perCustomer)), facts("2026-12-20")).rpc.plan!;
    assert.equal(check(1619).status, "match");
    assert.equal(check(1619).product, 3705 * 1619);
    assert.equal(check(1500).status, "short");
    assert.equal(check(1700).status, "over");
    assert.equal(evaluateGoals(plan(goals(1619)), facts("2026-12-20")).rev.plan, null);
    assert.equal(evaluateGoals(plan(goals(1619).slice(1)), facts("2026-12-20")).rpc.plan, null);
  });

  it("ends the 12 months where every channel has reported, takes the calendar year on Dec 31, and needs customers", () => {
    const rpc = [goal("rpc", { metric: "rev-per-customer:all", goalValue: 1619 })];
    // KEHE has reported through Feb 28: the window is Mar 1, 2026 to Feb 28, 2027, and leaves out Direct's March order.
    const late = [fact("2026-02-10", 1_000_000), fact("2026-03-05", 200_000, { channel: "KEHE" }), fact("2027-02-28", 300_000, { channel: "KEHE" }), fact("2027-03-20", 400_000)];
    assert.equal(evaluateGoals(plan(rpc), facts("2027-03-31", { revenue: late })).rpc.now, 500_000 / 2700);
    // Dec 31: Jan 1 to Dec 31 of the same year.
    const year = [fact("2026-12-31", 7), fact("2027-01-01", 100), fact("2027-12-31", 200)];
    assert.equal(evaluateGoals(plan(rpc), facts("2027-12-31", { revenue: year })).rpc.now, 300 / 2700);
    const none = evaluateGoals(plan(rpc), facts("2027-03-31", { revenue: late, now: levels("2027-03-31", 0), baseline: levels("2026-12-31", 0) }));
    assert.equal(none.rpc.now, null);
    assert.equal(none.rpc.baseline, null);
  });

  it("is green at exactly 1% off and not past it, and has no check without a revenue goal", () => {
    const goals = (perCustomer: number, revenue: number | null) => [
      goal("rev", { metric: "rev:all:all", goalValue: revenue }),
      goal("cust", { metric: "customers:all", unit: "count", goalValue: 1000 }),
      goal("rpc", { metric: "rev-per-customer:all", goalValue: perCustomer }),
    ];
    const check = (perCustomer: number, revenue: number | null = 1_000_000) => evaluateGoals(plan(goals(perCustomer, revenue)), facts("2026-12-20")).rpc.plan;
    assert.equal(check(1010)!.status, "match");
    assert.equal(check(990)!.status, "match");
    assert.equal(check(1011)!.status, "over");
    assert.equal(check(989)!.status, "short");
    assert.equal(check(1000, null), null);
  });

  it("names the run rate as store health, apart from the plan's number", () => {
    const options = { year: 2027, distributors: [] };
    assert.equal(metricOption("avg-rev:all", options)!.label, "Avg store run rate");
    assert.match(metricOption("avg-rev:all", options)!.info, /^What a typical store buys\. It does not add up to total revenue\./);
    assert.equal(metricOption("rev-per-customer:all", options)!.label, "Revenue per customer");
    assert.equal(metricOption("rev-per-customer:nationwide", options), null);
  });
});
