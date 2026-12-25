export const VELOCITY_TIPS = {
  section:
    "How much each point of distribution (POD) sells in a week. A can or Kava powder POD is one location carrying one flavor. A Kava extract or Kava flakes POD is one location buying that product. Each POD's clock starts at that location's first paid order of it. A POD 12+ months old counts its sales in the last 12 full calendar months ÷ 52 weeks; a newer one counts its sales since the first order ÷ the weeks since then (at least 1). PODs under 60 days are counted as too early and left out, and so are PODs with no sales in that span. Velocity adds up the counted PODs' sales and divides by their weeks. The four products are never mixed. Paid orders only: Direct customers and stores buying through DSD, KEHE or UNFI, never a distributor's own purchases. The tiles and tables are as of the end of the selected period.",
  can: "Can sales (or cans) of the counted Can PODs ÷ their weeks. A variety pack's revenue and cans are shared between its flavors. Can sales with no flavor reported are left out, because they have no POD.",
  powder: "Kava powder sales (or units) of the counted Kava powder PODs ÷ their weeks. Counts the three drink-mix flavors.",
  extract: "Kava extract sales (or units) of the counted locations ÷ their weeks.",
  flakes: "Kava flakes sales (or units) of the counted locations ÷ their weeks.",
  trend:
    "Each month on its own: that month's sales ÷ its average active PODs ÷ its weeks, where a POD is active for 180 days after its last order. Covers the 12 months up to the end of the selected period. The latest month can look low until distributors' store orders for it have landed.",
  flavor: "The same formula for one flavor at a time, using only that flavor's PODs. PODs counts the PODs in the velocity; too early ones are listed under it. Revenue counted is the sales those PODs' weeks cover. Highest dollar velocity first.",
  channel: "The same formula for each channel's own sales and PODs. A location that buys a flavor through two channels has a POD in each, with its own first order.",
  noUnits: "Some of these sales have no unit count in the crosswalk, so units per POD can't be worked out.",
  distributorCan:
    "Can sales through this distributor ÷ the weeks of its Can PODs. Each POD's clock starts at that location's first paid order of it. A POD 12+ months old counts its sales in the last 12 full calendar months ÷ 52 weeks; a newer one counts its sales since the first order ÷ the weeks since then (at least 1). PODs under 60 days are counted as too early and left out, and so are PODs with no sales in that span. Dollars first, cans below.",
  distributorPowder:
    "Kava powder sales through this distributor ÷ the weeks of its Kava powder PODs. Each POD's clock starts at that location's first paid order of it. A POD 12+ months old counts its sales in the last 12 full calendar months ÷ 52 weeks; a newer one counts its sales since the first order ÷ the weeks since then (at least 1). PODs under 60 days are counted as too early and left out, and so are PODs with no sales in that span. Dollars first, units below.",
} as const;
