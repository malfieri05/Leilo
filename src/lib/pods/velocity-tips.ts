export const VELOCITY_TIPS = {
  section:
    "How much each point of distribution (POD) sells in a week. Velocity = revenue (or units) in the period ÷ average active PODs in the period ÷ weeks in the period. A can or Kava powder POD is one location carrying one flavor. A Kava extract or Kava flakes POD is one location buying that product. A POD is active for 180 days after its last paid order, and the average counts the active PODs on every day of the period. The four products are never mixed. Paid orders only: Direct customers and stores buying through DSD, KEHE or UNFI, never a distributor's own purchases.",
  can: "Can revenue (or cans) ÷ average active Can PODs ÷ weeks. A variety pack's revenue and cans are shared between its flavors. Can sales with no flavor reported are left out, because they have no POD.",
  powder: "Kava powder revenue (or units) ÷ average active Kava powder PODs ÷ weeks. Counts the three drink-mix flavors.",
  extract: "Kava extract revenue (or units) ÷ average locations with an active Kava extract POD ÷ weeks.",
  flakes: "Kava flakes revenue (or units) ÷ average locations with an active Kava flakes POD ÷ weeks.",
  trend:
    "Each month on its own: that month's sales ÷ its average active PODs ÷ its weeks. Covers the 12 months up to the end of the selected period. The latest month can look low until distributors' store orders for it have landed.",
  flavor: "The same formula for one flavor at a time, using only that flavor's sales and that flavor's PODs. Highest dollar velocity first.",
  channel: "The same formula for each channel's own sales and PODs. A location that buys a flavor through two channels has a POD in each.",
  noUnits: "Some of these sales have no unit count in the crosswalk, so units per POD can't be worked out.",
  distributorCan:
    "Can sales through this distributor ÷ its average active Can PODs ÷ weeks in the period. A Can POD is one location carrying one flavor, active for 180 days after its last paid order. Dollars first, cans below.",
  distributorPowder:
    "Kava powder sales through this distributor ÷ its average active Kava powder PODs ÷ weeks in the period. Dollars first, units below.",
} as const;
