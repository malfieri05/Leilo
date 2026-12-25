import { NEW_CUSTOMER_BADGE_DAYS, NEW_CUSTOMER_TREND_WEEKS } from "@/config/new-customers";

const ORDERS =
  "Orders are the paid retailer orders the rest of the app counts: Direct #B- (and older #FL- and Airgoods-numbered orders) by fulfilled date, KEHE #K- and DSD #DSD- by created date. Orders of $0, such as samples, never count. Everything a location orders through one channel on one day is one order. Distributors and sub-distributors are left out.";

export const NC_TIPS = {
  page: `Locations whose first-ever paid order, in any channel, falls in the window, and existing customers whose first paid order in a different channel falls in it. ${ORDERS}`,
  window: "The window ends today and includes today. 30 days means today and the 29 days before it.",
  count:
    "Locations whose first-ever paid order, in any channel, is in the window. A location stays on the list for the whole window even after it reorders. New stores of an existing chain count too. The comparison is the same count for the window just before this one, with the same filters.",
  firstRevenue: "The first order of every location on the list, added up.",
  averageFirst: "First-order revenue divided by the number of new customers.",
  reordered: "The share of new customers with at least one more paid order day after the first one, in any channel.",
  byChannel:
    "New customers by the channel of their first order. When a location ordered through two channels on its first day, the larger order names the channel. Every filter applies except Channel.",
  trend: `New customers per week for the last ${NEW_CUSTOMER_TREND_WEEKS} weeks (weeks start Monday; the last one runs through today), by the channel of the first order. Every filter applies except the window.`,
  channelCount:
    "Existing customers with paid orders before the window in at least one channel, whose first paid order in a different channel is in the window. They are not on the New customers list.",
  channelRevenue: "The first order in the new channel of every location on this list, added up.",
  moves: "Each location counts once: from the channels it ordered through before the window, to the new channel.",
  bought:
    "What the first order held, from the SKU crosswalk: cans and Kava powder with the number of flavors, and whether it had Kava extract or Kava flakes. Lines missing from the crosswalk are not counted here.",
  reorderedColumn: "Yes, with the date of the next paid order day, or No.",
  since: "Paid order days after the first one, and their revenue.",
  runRate:
    "Average monthly revenue, all channels: its revenue ÷ months since the first order (a brand-new store's first order is its first month). Under 60 days it is marked Too early and left out of every average.",
  channelReordered: "Yes, with the date of the next paid order day in the new channel, or No.",
  existing: "The channels this location ordered through before the window, with the first order date in each.",
  loaded:
    "Orders are loaded through the dates below. KEHE and DSD reports arrive days later than Direct orders, so their newest customers show up later.",
  badge: `Shown for ${NEW_CUSTOMER_BADGE_DAYS} days after a location's first-ever paid order, or after its first paid order in a new channel. Same rules as the New Customers page.`,
  myAccounts:
    "Locations this rep owns that became new customers, or placed their first order in a new channel, in the last 30 days. Same rules as the New Customers page.",
} as const;
