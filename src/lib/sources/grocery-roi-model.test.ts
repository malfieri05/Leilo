import assert from "node:assert/strict";
import test from "node:test";
import { GROCERY_ROI_TEMPLATE_DEFAULTS } from "@/lib/finance/grocery-roi-defaults";
import { projectGroceryRoi } from "@/lib/finance/grocery-roi-model";

test("grocery ROI template week 1 matches spreadsheet", () => {
  const result = projectGroceryRoi(GROCERY_ROI_TEMPLATE_DEFAULTS);
  const week1 = result.weeks[0];
  assert.ok(week1);
  assert.equal(week1.cans, 216);
  assert.equal(week1.cases, 18);
  assert.ok(Math.abs(week1.grossRevenue - 574.56) < 0.02);
  assert.ok(Math.abs(week1.allowances - 34.47) < 0.02);
  assert.equal(result.totalFreeFillCost, 2332.8);
  assert.equal(result.weeksToSellThroughFreeFill, 3);
  assert.equal(result.spendWithinParameter, true);
});

test("grocery ROI template week 52 annualized profit", () => {
  const result = projectGroceryRoi(GROCERY_ROI_TEMPLATE_DEFAULTS);
  const week52 = result.weeks[result.weeks.length - 1];
  assert.ok(week52);
  assert.ok(Math.abs(week52.netProfit - 10_588.49) < 1);
  assert.ok(Math.abs((week52.netMargin ?? 0) - 35.44) < 0.15);
});