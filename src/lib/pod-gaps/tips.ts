import { GAP_RECENT_DAYS } from "@/lib/pod-gaps/model";

const LAG = `KEHE and DSD reports arrive days later than Direct orders, so a store whose latest distributor order has not been loaded yet can show a lost POD until the next report lands. This is the same ${GAP_RECENT_DAYS}-day window the POD counts on every page use.`;

export const GAP_TIPS = {
  page: `Locations with something they could carry and do not. Counted from paid retailer orders and line items mapped through the SKU crosswalk, the same as POD counts; samples and retired SKUs such as Luna Sleep never count, and only flavors Active on the crosswalk sheet are listed. Can, Kava powder, Kava extract and Kava flakes are kept apart. ${LAG}`,
  locations:
    "LOCATIONS with at least one gap of the chosen types, after the filters. Past customers are left out until you pick All.",
  missing:
    "LOCATIONS missing at least one flavor. A missing flavor is an Active can or Kava powder flavor the location never bought, counted only inside a product type it already buys with a known flavor. Cans reported as \"flavor not reported\" (DSD) show no missing flavors, since we cannot tell which they carry.",
  opportunity:
    "LOCATIONS with at least one product opportunity: Can, Kava powder, Kava extract or Kava flakes, never bought, and a fit for the location's Industry Type. Admins set the fit per Industry Type on Admin > Product Fit: Always, Never, or Auto, which is a fit when enough active stores of the same Industry Type bought it in the last 12 months. Each one shows why it was flagged.",
  allTypes:
    "On: every product type the location never bought is listed, whether or not it fits the Industry Type. Off (the default): only product opportunities.",
  product: "Only gaps in these product types: missing flavors, product opportunities and lost PODs of Can, Kava powder, Kava extract or Kava flakes.",
  accountOpportunities:
    "Per product type: active LOCATIONS of this account (not Past customers) where it is a product opportunity, of all its active locations.",
  lost: `LOCATIONS with at least one lost POD: a can or Kava powder flavor, or Kava extract or Kava flakes, bought before but not in the last ${GAP_RECENT_DAYS} days. ${LAG}`,
  past: "Past customers (no order in 180 days, or Past in HubSpot) with gaps. They are hidden until you pick All.",
  revenue: "Paid retailer revenue in the last 12 months, through today.",
  lastOrder: "The location's last paid retailer order.",
  channel: "Channels the location ordered through in the last 12 months, or ever if it has not ordered in 12 months.",
  partner: "DSD partners on the location's orders in the same 12 months.",
  flavors: `Per Active flavor, over the filtered locations. Carrying: active LOCATIONS that bought the flavor in the last ${GAP_RECENT_DAYS} days. Not carrying: active LOCATIONS that buy that product type now (any flavor of it) but not this flavor. Lost lately: LOCATIONS whose last order of the flavor was ${GAP_RECENT_DAYS} to ${GAP_RECENT_DAYS * 2} days ago, so it dropped off in the last ${GAP_RECENT_DAYS} days. ${LAG}`,
  account: `Per Active flavor, how many of the account's ordering stores (LOCATIONS with a paid order in the last ${GAP_RECENT_DAYS} days) bought it in those ${GAP_RECENT_DAYS} days. Gap counts are LOCATIONS of this account. ${LAG}`,
  location: `Missing flavors are Active flavors never bought, inside product types the location buys. Lost PODs were bought before but not in the last ${GAP_RECENT_DAYS} days, with the last order date. ${LAG}`,
  rep: "LOCATIONS in this book (not Past customers) with at least one POD gap: a missing flavor, a product opportunity or a lost POD. Opens POD Gaps filtered to this owner.",
} as const;
