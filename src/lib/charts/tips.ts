export const CHART_TIPS = {
  flow: "How many LOCATIONS were active, month by month. A location is active for 180 days after its last paid order, then it is lost (moved to Past Customer). New is a location's first paid order in this view. Reactivated is an order after it had been lost. Start + new + reactivated − lost = end, and each month starts where the last one ended. A channel page only looks at orders through that channel. Click a bar for its locations.",
  pods: "Active PODs at the end of each of the last 12 months, counted like the POD cards: PODs on a paid order in a window as long as the selected period, ending that month. The last point is the card. All time counts every POD ordered up to that month. The four products have their own scale and are never added together.",
  statesAll:
    "Paid orders in the period by state: the ship-to state for Direct, the store's state for DSD, KEHE and UNFI. A location counts once, with all its orders and Can PODs, in the state of its latest order. State totals add up to the store-level sales shown here. That is not Total revenue above, which counts invoices to distributors instead of what stores bought from them.",
  states:
    "Paid orders in the period by state: the ship-to state for Direct, the store's state for DSD, KEHE and UNFI. A location counts once, with all its orders and Can PODs, in the state of its latest order. State totals add up to the total shown here.",
  territory: "Outlines are each partner's Distributor Territory in HubSpot: whole states, named counties, or a 40-mile circle around a metro.",
  cohorts:
    "ACCOUNTS grouped by the quarter of their first paid order in this view. Each band is what those accounts bought over time, and the bands add up to all store-level sales in the period. Still active is the share of a cohort's accounts with a paid order in the 180 days up to the period end. The chart joins older quarters into one band; the table lists every quarter.",
} as const;
