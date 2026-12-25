import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACK_WEIGHTED, expectedFromQuarters, expectedLevel, expectedRevenue, monthShares, paceRatio, paceStatus, rampedMonths } from "@/lib/goals/pace";

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const near = (value: number, want: number, within = 1e-6) => assert.ok(Math.abs(value - want) <= within, `${value} vs ${want}`);
const months = [200, 210, 280, 300, 330, 350, 380, 390, 360, 340, 330, 430];

describe("ramped pace", () => {
  it("solves the ramp so the year equals the goal", () => {
    for (const goal of [sum(months) * 1.54, sum(months), sum(months) * 0.9, sum(months) * 4]) near(sum(rampedMonths(months, goal)), goal);
  });

  it("starts January at half the annual growth and rises by the same step", () => {
    const goal = sum(months) * 1.5;
    const growth = rampedMonths(months, goal).map((value, index) => value / months[index] - 1);
    near(growth[0], 0.25);
    const step = growth[1] - growth[0];
    assert.ok(step > 0);
    for (let index = 1; index < 12; index += 1) near(growth[index] - growth[index - 1], step);
  });

  it("asks for less than an even split early and all of it by Dec 31", () => {
    const goal = sum(months) * 1.5;
    assert.ok(expectedRevenue(months, goal, 2027, "2027-03-31") < sum(months.slice(0, 3)) * 1.5);
    near(expectedRevenue(months, goal, 2027, "2027-12-31"), goal);
    near(expectedRevenue(months, goal, 2027, "2026-12-31"), 0);
  });

  it("counts part of a month by its days", () => {
    near(monthShares(2027, "2027-02-14")[1], 0.5);
    near(monthShares(2028, "2028-02-29")[1], 1);
    assert.deepEqual(monthShares(2027, "2027-02-14").slice(2), Array(10).fill(0));
  });

  it("spreads a line with few selling months evenly, and a new one along the curve", () => {
    const lumpy = [0, 0, 30, 0, 0, 0, 90, 0, 0, 0, 0, 0];
    near(rampedMonths(lumpy, 120)[0], 10);
    near(sum(rampedMonths(lumpy, 240)), 240);
    const fresh = rampedMonths(Array(12).fill(0), 1200);
    near(sum(fresh), 1200);
    near(fresh[0], 50);
    near(sum(BACK_WEIGHTED), 1);
    near(BACK_WEIGHTED[11] / BACK_WEIGHTED[0], 3);
  });

  it("moves a count from its start to its goal, up or down", () => {
    near(expectedLevel(2598, 3705, 2027, "2026-12-31"), 2598);
    near(expectedLevel(2598, 3705, 2027, "2027-12-31"), 3705);
    assert.ok(expectedLevel(2598, 3705, 2027, "2027-06-30") < (2598 + 3705) / 2);
    near(expectedLevel(110, 50, 2027, "2027-12-31"), 50);
  });

  it("follows quarterly targets", () => {
    const targets = [275, 385, 470, 448];
    near(expectedFromQuarters(targets, 2027, "2027-03-31"), 275);
    near(expectedFromQuarters(targets, 2027, "2027-04-01"), 275 + 385 / 91);
    near(expectedFromQuarters(targets, 2027, "2027-12-31"), 1578);
    near(expectedFromQuarters(targets, 2027, "2026-12-31"), 0);
  });

  it("draws the line at 95% and 105%", () => {
    assert.equal(paceStatus(1.05), "ahead");
    assert.equal(paceStatus(1.049), "on");
    assert.equal(paceStatus(0.95), "on");
    assert.equal(paceStatus(0.949), "behind");
    assert.equal(paceStatus(paceRatio(40, 60, true)!), "ahead");
    assert.equal(paceStatus(paceRatio(80, 60, true)!), "behind");
    assert.equal(paceRatio(0, 0), null);
  });
});

describe("a goal far below last year", () => {
  it("shrinks evenly instead of going under zero", () => {
    const wound = rampedMonths(Array(12).fill(10_000), 24_000);
    assert.ok(wound.every((value) => value > 0));
    near(wound.reduce((sum, value) => sum + value, 0), 24_000);
    assert.ok(expectedRevenue(Array(12).fill(10_000), 24_000, 2027, "2027-09-30") < 24_000);
  });
});
