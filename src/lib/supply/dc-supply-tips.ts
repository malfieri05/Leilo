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
import {
  KEHE_PO_BOOKING_LEAD_DAYS,
  KEHE_PO_LEAD_DAYS,
  KEHE_PO_MEASURED_LEAD_MIN,
  KEHE_PO_ROUNDING_UNITS,
  KEHE_PO_SEED_WINDOW_DAYS,
} from "@/config/kehe-po";

const PO_MATCHING = `KEHE POs are the #B- orders sold to KEHE in HubSpot; the DC comes from the order's Notes (DC55), or the shipping address when Notes name none. At the first stock report, the newest POs whose units add up to KEHE's Quantity On PO are taken as on order (POs over ${KEHE_PO_SEED_WINDOW_DAYS} days old as received). After that, a PO counts as booked from its HubSpot date, or up to ${KEHE_PO_BOOKING_LEAD_DAYS} days before it when On PO shows it earlier (the order is entered after the PO arrives). A drop in On PO is matched to the open PO lines that add up to it, oldest first, within ${KEHE_PO_ROUNDING_UNITS} units or 1%: a PO Leilo has shipped that is still active in HubSpot was delivered then; one HubSpot shows as cancelled or reduced was cancelled. Active POs are tried before cancelled ones, and KEHE may book any of the pending POs. A drop smaller than the oldest open PO is a partial receipt, counted only when on hand rose. A full PO can be delivered while on hand falls, when stores took more than arrived; where on hand rose the match is preferred. A change nothing matches is listed as unexplained.`;

const MOVEMENT = `Between two stock reports, units out = previous on hand + units received − current on hand. Units received are the KEHE PO deliveries matched in that interval (see KEHE POs against the stock reports): a measured interval. Where the HubSpot POs do not explain the change in On PO, the interval is estimated instead: a receipt is the PO drop when on hand rose with it, and when on hand rose with no PO drop, or by more than it, units out come from the same DC × SKU's rate over the nearest measured intervals (up to ${NEAREST_MEASURED_INTERVALS} on each side, within ${MOVEMENT_WINDOW_DAYS} days). Only an interval with no usable numbers, or a row with no measured interval at all, is skipped.`;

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
  weekly: `ARK's estimate of units the DC ships a week. ${MOVEMENT} Measured and estimated units out over the last ${MOVEMENT_WINDOW_DAYS} days ÷ those days × 7.`,
  arkWeeksOnHand: `On hand ÷ ARK weekly movement. 0 when nothing is on hand. "No movement" when units sit and none moved in the window.`,
  arkWeeksOnPo: "On PO ÷ ARK weekly movement.",
  keheWeeksOnHand: `KEHE's own Weeks on Hand from the report. "Ignored" on a KEHE data error row.`,
  keheWeeksOnPo: `KEHE's own Weeks on PO from the report. "Ignored" on a KEHE data error row.`,
  difference: "ARK weeks on hand − KEHE weeks on hand. Positive means ARK sees more weeks than KEHE.",
  confidence: `How many measured intervals between reports the estimate uses in the window (estimated intervals do not count): High is ${HIGH_CONFIDENCE_INTERVALS} or more, Medium ${MEDIUM_CONFIDENCE_INTERVALS} to ${HIGH_CONFIDENCE_INTERVALS - 1}, Low under ${MEDIUM_CONFIDENCE_INTERVALS}. Hover a value for the measured, estimated and skipped counts.`,
  estimated: `Intervals in the window whose units out are estimated because the HubSpot KEHE POs do not explain the change in On PO: the receipt is taken from the PO drop, or the rate from the nearest measured intervals within ${MOVEMENT_WINDOW_DAYS} days.`,
  flags: `No movement: units on hand with zero weeks on hand and zero weeks on PO, so KEHE shows no sales of the SKU at the DC; the date is the first report of the streak ("since at least" when it reaches the first report ARK has). No movement ${NO_MOVEMENT_LONG_DAYS}+ days and At risk of KEHE discontinuation (${DISCONTINUATION_RISK_DAYS}+ days) use the same streak. KEHE data error: Weeks on Hand equals Quantity On Hand, so KEHE's weeks are ignored. KEHE may be off: ARK and KEHE weeks on hand differ by more than ${Math.round(KEHE_OFF_SHARE * 100)}% of KEHE's figure with High or Medium confidence.`,
  risk: `DC × SKU rows that have shown No movement for ${DISCONTINUATION_RISK_DAYS} days or more in a row: units on hand with zero weeks on hand and zero weeks on PO in every report. KEHE may stop carrying a SKU that does not move at a DC.`,
  method: `Checks ARK's method at network level: ARK's estimated units out across all 12 DCs against units KEHE shipped to stores, from the KEHE sales orders ARK already has, in the same sales weeks (Sunday to Saturday weeks the stock history fully covers). KEHE does not say which DC serves each store, so this cannot check one DC. Only SKUs in the stock reports count on both sides; 4-packs are counted as packs, like the stock report. Days inside a skipped interval use that row's weekly movement. This check never adjusts the estimates. % difference = (ARK − actual) ÷ actual.`,
  summary: `From Stock Status: the DC × SKU rows with the fewest ARK weeks on hand (on hand ÷ ARK's weekly movement estimate from the stock report history), and how many rows show No movement (units on hand with zero KEHE weeks on hand and on PO).`,
  nextDelivery: `The earliest expected arrival among the open HubSpot KEHE POs for the DC × SKU (PO date + the DC's measured lead times once it has ${KEHE_PO_MEASURED_LEAD_MIN} deliveries, else + ${KEHE_PO_LEAD_DAYS.min / 7} to ${KEHE_PO_LEAD_DAYS.max / 7} weeks). "Runs out before PO arrives" when ARK weeks on hand are fewer than the weeks from today to the start of that window.`,
  openPos: `KEHE POs (#B- orders to KEHE in HubSpot) not yet received or cancelled, matched to the stock reports. Expected arrival is the PO date + the DC's measured lead times once it has ${KEHE_PO_MEASURED_LEAD_MIN} deliveries, else + ${KEHE_PO_LEAD_DAYS.min / 7} to ${KEHE_PO_LEAD_DAYS.max / 7} weeks. Late: open more than ${KEHE_PO_LEAD_DAYS.max / 7} weeks and not received. "Not on KEHE's PO yet": KEHE's On PO does not show it in the newest report. Units are in stock report units (4-packs in packs).`,
  poCheck: `Checks KEHE's Quantity On PO in every stock report against the open HubSpot KEHE POs for the same DC × SKU (paid, not cancelled, dated by the report, not yet received). ${PO_MATCHING}`,
  poMatched: "DC × SKU report rows where KEHE's On PO equals the open HubSpot POs dated by that report, within rounding. A PO KEHE booked before its HubSpot date shows as a mismatch for those days.",
  poDeliveries: "Intervals where On PO dropped (or stayed flat while a new PO was booked) by a PO Leilo shipped and HubSpot still shows as active.",
  poCancellations: "Intervals where On PO dropped by a PO, or part of one, that HubSpot shows as cancelled or reduced.",
  poUnexplained: "Intervals where On PO changed by units no HubSpot PO explains: it fell by more, or rose with no PO in HubSpot.",
  leadTime: `Days from the PO date to the stock report that first showed it received, one per PO and report (the receipt was within the two days before that report). Typical is the median. Until a DC has ${KEHE_PO_MEASURED_LEAD_MIN} measured deliveries, a PO is expected ${KEHE_PO_LEAD_DAYS.min / 7} to ${KEHE_PO_LEAD_DAYS.max / 7} weeks after its date.`,
} as const;
