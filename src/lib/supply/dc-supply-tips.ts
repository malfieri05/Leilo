import {
  AMBER_UP_TO_WEEKS,
  HIGH_CONFIDENCE_INTERVALS,
  NEAREST_MEASURED_INTERVALS,
  KEHE_OFF_SHARE,
  MEDIUM_CONFIDENCE_INTERVALS,
  MOVEMENT_WINDOW_DAYS,
  RED_UNDER_WEEKS,
} from "@/lib/supply/dc-movement";
import { DISCONTINUATION_RISK_DAYS, NO_MOVEMENT_LONG_DAYS } from "@/lib/supply/stock-labels";

const MOVEMENT = `Between two stock reports, units out = previous on hand + units received − current on hand. A receipt counts only when on hand rose and on PO dropped at the same time; its size is the PO drop. A PO drop with no rise in on hand is never counted as a delivery, since it may be a cancellation. When on hand rose with no PO drop, or by more than the PO drop, the delivery's size is unknown: that interval's units out are estimated from the same DC × SKU's rate over the nearest measured intervals (up to ${NEAREST_MEASURED_INTERVALS} on each side, within ${MOVEMENT_WINDOW_DAYS} days). Only an interval with no usable numbers, or a row with no measured interval at all, is skipped.`;

/** Info tips for KEHE weeks of supply by DC. Every number on the chart, table and method check has one here. */
export const DC_SUPPLY_TIPS = {
  panel: `ARK's own weeks of supply for each KEHE DC, worked out from the dated KEHE Stock Status reports instead of KEHE's weeks. ${MOVEMENT} Weekly movement = measured and estimated units out over the last ${MOVEMENT_WINDOW_DAYS} days of reports (all history until there are ${MOVEMENT_WINDOW_DAYS} days) ÷ those days × 7. ARK weeks on hand = on hand ÷ weekly movement; ARK weeks on PO = on PO ÷ weekly movement. Nothing is scaled to match KEHE: the point is to see where KEHE's weeks may be wrong. Refreshed after each daily stock job.`,
  chart: `One bar per DC: ARK weeks on hand (solid) stacked with ARK weeks on PO (lighter). The diamond is KEHE's own total weeks (weeks on hand + weeks on PO): the DC subtotal row for All SKUs, the SKU's row for one SKU, none on a KEHE data error. For All SKUs, ARK weeks = units of the SKUs that move ÷ their summed weekly movement. Stock with No movement or no estimate yet is left out, so it cannot hide a SKU that is running low; a DC where nothing moves shows No movement. The red line is ${RED_UNDER_WEEKS} weeks and the amber line ${AMBER_UP_TO_WEEKS} weeks, measured against weeks on hand only.`,
  table: `One row per DC × SKU in the newest stock report. ARK weeks on hand is red under ${RED_UNDER_WEEKS} weeks and amber from ${RED_UNDER_WEEKS} to ${AMBER_UP_TO_WEEKS}, from units on hand only: stock on PO does not hide a shortage.`,
  dc: "The KEHE distribution center (DC).",
  sku: "The SKU, from KEHE's product description and UPC.",
  onHand: "Quantity On Hand at the DC in the newest KEHE report. Cans and drink-mix sticks are single units; 4-packs are packs.",
  onPo: "Quantity On Purchase Order: units ordered for the DC that have not arrived, in the newest report.",
  onSalesOrder: "Quantity on Sales Order: units stores have ordered from the DC that have not shipped, in the newest report.",
  weekly: `ARK's estimate of units the DC ships a week. ${MOVEMENT} Valid units out over the last ${MOVEMENT_WINDOW_DAYS} days ÷ those days × 7.`,
  arkWeeksOnHand: `On hand ÷ ARK weekly movement. 0 when nothing is on hand. "No movement" when units sit and none moved in the window.`,
  arkWeeksOnPo: "On PO ÷ ARK weekly movement.",
  keheWeeksOnHand: `KEHE's own Weeks on Hand from the report. "Ignored" on a KEHE data error row.`,
  keheWeeksOnPo: `KEHE's own Weeks on PO from the report. "Ignored" on a KEHE data error row.`,
  difference: "ARK weeks on hand − KEHE weeks on hand. Positive means ARK sees more weeks than KEHE.",
  confidence: `How many measured intervals between reports the estimate uses in the window (estimated intervals do not count): High is ${HIGH_CONFIDENCE_INTERVALS} or more, Medium ${MEDIUM_CONFIDENCE_INTERVALS} to ${HIGH_CONFIDENCE_INTERVALS - 1}, Low under ${MEDIUM_CONFIDENCE_INTERVALS}. Hover a value for the measured, estimated and skipped counts.`,
  estimated: `Intervals in the window whose units out are estimated: on hand rose by more than the PO drop, so the delivery's size is unknown, and the rate comes from the nearest measured intervals within ${MOVEMENT_WINDOW_DAYS} days.`,
  flags: `No movement: units on hand with zero weeks on hand and zero weeks on PO, so KEHE shows no sales of the SKU at the DC; the date is the first report of the streak ("since at least" when it reaches the first report ARK has). No movement ${NO_MOVEMENT_LONG_DAYS}+ days and At risk of KEHE discontinuation (${DISCONTINUATION_RISK_DAYS}+ days) use the same streak. KEHE data error: Weeks on Hand equals Quantity On Hand, so KEHE's weeks are ignored. KEHE may be off: ARK and KEHE weeks on hand differ by more than ${Math.round(KEHE_OFF_SHARE * 100)}% of KEHE's figure with High or Medium confidence.`,
  risk: `DC × SKU rows that have shown No movement for ${DISCONTINUATION_RISK_DAYS} days or more in a row: units on hand with zero weeks on hand and zero weeks on PO in every report. KEHE may stop carrying a SKU that does not move at a DC.`,
  method: `Checks ARK's method at network level: ARK's estimated units out across all 12 DCs against units KEHE shipped to stores, from the KEHE sales orders ARK already has, in the same sales weeks (Sunday to Saturday weeks the stock history fully covers). KEHE does not say which DC serves each store, so this cannot check one DC. Only SKUs in the stock reports count on both sides; 4-packs are counted as packs, like the stock report. Days inside a skipped interval use that row's weekly movement. This check never adjusts the estimates. % difference = (ARK − actual) ÷ actual.`,
  summary: `From Stock Status: the DC × SKU rows with the fewest ARK weeks on hand (on hand ÷ ARK's weekly movement estimate from the stock report history), and how many rows show No movement (units on hand with zero KEHE weeks on hand and on PO).`,
} as const;
