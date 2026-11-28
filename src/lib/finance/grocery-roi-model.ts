import { GROCERY_ROI_WEEK_COLUMNS } from "@/lib/finance/grocery-roi-defaults";

export type GroceryRoiAssumptions = {
  priceToAccount: number;
  keheConnectBiFeeRate: number;
  termDiscountRate: number;
  spoilsAllowanceRate: number;
  cogsPerCan: number;
  fulfillmentCostPerCan: number;
  totalLocations: number;
  unitsSoldPerWeekPerSku: number;
  casesPerStorePerFlavorFreeFill: number;
  totalFacings: number;
  annualRecurringMarketingSpend: number;
  merchandisingCost: number;
  promoSpend: number;
  totalUpfrontMarketingSpend: number;
  maximumAvailableMarketingSpend: number;
  freeFillCostPerCase: number;
};

export type GroceryRoiWeekRow = {
  week: number;
  cans: number;
  cases: number;
  grossRevenue: number;
  allowances: number;
  freeFill: number;
  netSales: number;
  cogs: number;
  grossProfit: number;
  grossMargin: number | null;
  fulfillment: number;
  recurringMarketing: number;
  netProfit: number;
  netMargin: number | null;
};

export type GroceryRoiSummary = {
  casesFreeFill: number;
  totalFreeFillCost: number;
  totalCansPerWeekAtSteadyState: number;
  totalCansFreeFilled: number;
  weeksToSellThroughFreeFill: number | null;
  totalCostToEnter: number;
  totalMarketingSpend: number;
  spendWithinParameter: boolean;
  annualizedProfit: number;
  annualizedNetMargin: number | null;
  weeks: GroceryRoiWeekRow[];
};

const CANS_PER_CASE = 12;

export function projectGroceryRoi(input: GroceryRoiAssumptions): GroceryRoiSummary {
  const allowanceRate = input.keheConnectBiFeeRate + input.termDiscountRate + input.spoilsAllowanceRate;
  const casesFreeFill =
    input.totalLocations * input.casesPerStorePerFlavorFreeFill * input.totalFacings;
  const totalFreeFillCost = casesFreeFill * input.freeFillCostPerCase;
  const steadyCansPerWeek =
    input.totalLocations * input.unitsSoldPerWeekPerSku * input.totalFacings;
  const totalCansFreeFilled = casesFreeFill * CANS_PER_CASE;
  const weeksToSellThrough =
    steadyCansPerWeek > 0 ? totalCansFreeFilled / steadyCansPerWeek : null;

  const recurringPerWeek = input.annualRecurringMarketingSpend / 52;

  const weeks = GROCERY_ROI_WEEK_COLUMNS.map((week) => {
    const cans = steadyCansPerWeek * week;
    const cases = cans / CANS_PER_CASE;
    const grossRevenue = cans * input.priceToAccount;
    const allowances = grossRevenue * allowanceRate;
    const freeFill = totalFreeFillCost;
    const netSales = grossRevenue - allowances - freeFill;
    const cogs = cans * input.cogsPerCan;
    const grossProfit = netSales - cogs;
    const grossMargin = grossRevenue !== 0 ? (grossProfit / grossRevenue) * 100 : null;
    const fulfillment = cans * input.fulfillmentCostPerCan;
    const recurringMarketing = recurringPerWeek * week;
    const netProfit =
      grossProfit -
      fulfillment -
      recurringMarketing -
      input.merchandisingCost -
      input.promoSpend -
      input.totalUpfrontMarketingSpend;
    const netMargin = grossRevenue !== 0 ? (netProfit / grossRevenue) * 100 : null;
    return {
      week,
      cans,
      cases,
      grossRevenue,
      allowances,
      freeFill,
      netSales,
      cogs,
      grossProfit,
      grossMargin,
      fulfillment,
      recurringMarketing,
      netProfit,
      netMargin,
    };
  });

  const finalWeek = weeks[weeks.length - 1];
  const discretionaryMarketing =
    input.merchandisingCost + input.promoSpend + input.totalUpfrontMarketingSpend;
  const spendWithinParameter = discretionaryMarketing <= input.maximumAvailableMarketingSpend;

  return {
    casesFreeFill,
    totalFreeFillCost,
    totalCansPerWeekAtSteadyState: steadyCansPerWeek,
    totalCansFreeFilled,
    weeksToSellThroughFreeFill: weeksToSellThrough,
    totalCostToEnter: totalFreeFillCost,
    totalMarketingSpend: discretionaryMarketing + totalFreeFillCost,
    spendWithinParameter,
    annualizedProfit: finalWeek?.netProfit ?? 0,
    annualizedNetMargin: finalWeek?.netMargin ?? null,
    weeks,
  };
}