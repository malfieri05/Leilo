import { REP_ACTIVITY_DAYS, REP_NO_CONTACT_DAYS } from "@/config/sales-reps";
import { POD_ACTIVE_DAYS } from "@/config/sku-pods";

export const REP_TIPS = {
  revenue:
    "Paid retailer orders in the period from the locations this rep owns in HubSpot. It counts sales to stores, direct or through a distributor, so it is not the same as Total revenue on Sales overview, which counts what distributors bought from Leilo.",
  accounts: "Accounts this rep owns in HubSpot that have ever placed a paid order in this region. A chain counts once.",
  locations: "Locations this rep owns in HubSpot that have ever placed a paid order in this region. A location can have a different owner from its account.",
  newLocations: "Locations whose first paid order falls in the period.",
  pods: `A POD is one location carrying one flavor, or one location carrying Kava extract or Kava flakes. It is gained on the first order, or on an order after more than ${POD_ACTIVE_DAYS} days without one. It is lost ${POD_ACTIVE_DAYS} days after the last order. The four kinds are never added together.`,
  overdue: "Locations the Reorder Radar flags as of today: more than 1.5 times their usual gap since the last order.",
  activities: `Notes, calls, emails and meetings this person logged in HubSpot in the last ${REP_ACTIVITY_DAYS} days. Region and period do not change it.`,
  noContact: `Accounts this rep owns with no note, call, email or meeting logged by anyone in the last ${REP_NO_CONTACT_DAYS} days, on the account or any location under it. HubSpot activity is loaded for the last 12 months.`,
  atRisk: "Locations 120 to 179 days since their last paid order, as of the end of the period.",
  newest: "Every location the rep owns, newest first order first.",
  topLocations:
    "Locations this rep owns with revenue in the period, highest first. Can PODs are the can flavors bought in the last 90 days. Locations you hid are left out, but the share is of all the rep's revenue.",
  topAccounts:
    "The same revenue rolled up to accounts, highest first. An account counts only the locations this rep owns. Channels and Can PODs (can flavors bought in the last 90 days) are for the whole account. Accounts you hid are left out; one with only some locations hidden keeps its full numbers. The share is of all the rep's revenue.",
  channel: "Every channel it ordered through in the last 12 months, with the DSD partner. If it has not ordered in 12 months, every channel it ever used.",
  overdueChannel: "The channel of its last order, with the DSD partner.",
  lifetime: "All paid orders this location has ever placed, in any period.",
  runRate:
    "Average monthly revenue, all channels. 12+ months as a customer: the last 12 full months ÷ 12. Newer: all its revenue ÷ months since the first order. Under 60 days it is marked Too early and left out of averages. On the overdue list this is the revenue at risk: what a month without the location costs.",
  accountRunRate:
    "The average of the account's locations' monthly revenue, leaving out locations under 60 days old. A self-distribution chain shows its own figure.",
  hidden:
    "Locations and accounts you removed from your lists, for any rep or region. Only your My Accounts leaves them out. Everyone else, and every other page, still shows them. One comes back by itself when a new paid order for it reaches ARK after you hid it, even a late KEHE or DSD report dated earlier.",
} as const;
