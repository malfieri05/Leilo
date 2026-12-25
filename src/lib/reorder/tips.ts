import { REORDER_MIN_ORDERS, REORDER_OVERDUE_TIMES, REORDER_PAST_DAYS } from "@/config/reorder";

export const REORDER_TIP = `The typical gap is the middle number of days between a location's paid orders, all time. A location is overdue once the days since its last order pass ${REORDER_OVERDUE_TIMES} times that gap. Locations with fewer than ${REORDER_MIN_ORDERS} orders are not scored. Orders on the same day count once, and credits are left out.`;

export const REORDER_TIPS = {
  overdue: REORDER_TIP,
  atRisk:
    "Revenue at risk adds up the average monthly revenue of every overdue location on the list: what a month without them costs. A location's average is its last 12 full months of paid revenue ÷ 12, or, under a year as a customer, its revenue ÷ months since the first order. Locations under 60 days (Too early) show their figure on the row but are not added in.",
  runRate:
    "The location's average monthly revenue, all channels. 12+ months as a customer: the last 12 full months ÷ 12. Newer: all its revenue ÷ months since the first order. Under 60 days it is marked Too early.",
  channel: "Each location counts in the channel of its last order, so the channels add up to the total.",
  gap: "The middle number of days between this location's paid orders, all time.",
  times: `Days since the last order divided by the typical gap. Above ${REORDER_OVERDUE_TIMES}x is overdue.`,
  average: "The location's paid revenue divided by the number of days it ordered on, all time.",
  lastAmount: "Everything the location ordered on its last order date.",
  partner: "The DSD partner on the location's last order, from the order's partner label and source store.",
  counts: `Both numbers count overdue locations. Past customers have gone ${REORDER_PAST_DAYS} days or more without an order, the same cutoff customer status uses. The list leaves them out until you pick Past or All.`,
} as const;
