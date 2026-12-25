/** Hover copy for the directory pages. One place so the wording stays the same everywhere. */
export const DIRECTORY_TIPS = {
  locationRunRate:
    "Average monthly revenue across all channels. A location whose first paid order is 12 or more full months old: its revenue in the 12 full months before this month, divided by 12. A newer one: its revenue since the first order, divided by the months since (at least 1). Under 60 days it is marked Too early and left out of every average. A store of a self-distribution chain shows the chain's, divided by the chain's active locations. Annual is 12 times the monthly figure.",
  accountRunRate:
    "The average of the account's locations' monthly revenue (each location as on the Locations list), leaving out locations under 60 days (Too early) and locations with no revenue in their window. A self-distribution chain shows the chain's own monthly revenue. Marked Too early when every location is under 60 days.",
  accountStatus:
    "Account status is the best status among the account's locations, in this order: Key, Mature, New, At Risk, Past Customer. Each location's status comes from its paid order count and recency (Past Customer from its HubSpot Type).",
  locationStatus:
    "Location status comes from paid order count and recency: Key is 16 or more orders and the last one under 120 days ago, Mature is 3 to 15 orders, New is 1 or 2, At Risk is 120 to 179 days since the last order. After 180 days there is no status unless the HubSpot Type is Past Customer.",
  vsLastYear:
    "Revenue in the selected period compared with the same dates last year. Blank when there was no revenue in the prior period, and for All time.",
  industryType:
    "From the HubSpot industry_type property, not HubSpot's standard Industry. Needs a type means the property is empty.",
  locationsOrdering:
    "Locations ordering counts the account's locations that placed a paid order in the selected period. Total locations is every HubSpot company under the account, plus the account itself when it orders.",
  penetration:
    "Penetration is locations ordering divided by total locations. It is capped at 100%, because a store can order in a region that differs from the state HubSpot has on file for it.",
  skusCarried:
    "Can PODs are the can flavors (out of six) on paid orders in the last 90 days, up to the end of the selected period. A pack counts every flavor in it, retired packs included. Samples and DSD cans with no flavor reported do not count; a store whose only cans had no flavor shows Carries cans. The formats and other products (powders, extract, flakes, shots, tinctures, capsules) bought then are listed under the number. Kava powder, Kava extract and Kava flakes PODs are counted on their own.",
  mixPods:
    "Kava powder PODs are the drink-mix flavors (Berry, Lemon Lime, Orange) on paid orders in the last 90 days, up to the end of the selected period. Sticks and the Drink Mix Variety both count. Bulk kava powder does not. They are never added to the other PODs.",
  extractPods:
    "Kava extract PODs count 1 for each location with a paid Kava Extract line (crosswalk Product Type) in the last 90 days, up to the end of the selected period. For an account, that is how many of its locations bought it. Samples do not count. Never added to the other PODs.",
  flakesPods:
    "Kava flakes PODs count 1 for each location with a paid Kava Flakes line (crosswalk Product Type) in the last 90 days, up to the end of the selected period. For an account, that is how many of its locations bought it. Samples do not count. Never added to the other PODs.",
  keheLocations:
    "The KEHE directory count excludes distributor-named companies, so it can be a few lower than the KEHE page, which counts every company on a KEHE order.",
  firstOrderDate: "The date of the first paid order Leilo sold to this distributor (the first paid invoice to them).",
  fillRate: "Fill rate is product dollars shipped divided by dollars ordered. Only KEHE reports it. Other distributors show Not tracked.",
  locationFillRate:
    "Product dollars KEHE shipped to this store divided by dollars it ordered, by KEHE report week in the selected period. Only KEHE reports it. Opens the Stock Status / Fill Rates page for this store.",
  distributorType:
    "DSD partners have the HubSpot industry_type Regional or Independent Distributor. KEHE and UNFI are recognized by company name. Every other distributor company is Other.",
  distributorStatus: "From the HubSpot Type: Active, Past, or Prospect Distributor.",
  distributorTerritory: "The HubSpot Distributor Territory text. The State / territory filter uses the states it names, or the distributor's own state when it names none.",
  distributorAccounts:
    "Accounts with a paid order through this distributor in the selected region and period. A chain counts once.",
  distributorLocations:
    "Locations with a paid order through this distributor in the selected region and period. Each store counts once. The KEHE count here excludes distributor-named companies, so it can be a few lower than the KEHE page.",
  salesTo: "Paid orders this distributor placed with Leilo in the selected period. Region does not change this number.",
  salesThrough: "Paid retailer orders that went through this distributor in the selected region and period.",
  distributorSkus:
    "Can PODs are the can flavors (out of six) in the last 12 months: what retailers ordered through this distributor, or what it bought from Leilo when there are no sales through. A pack counts every flavor in it. Samples and DSD cans with no flavor reported do not count. Kava powder, Kava extract and Kava flakes PODs are counted on their own.",
  distributorMixPods:
    "Kava powder PODs are the drink-mix flavors (Berry, Lemon Lime, Orange) in the last 12 months, by the same rule as can PODs. They are never added to the other PODs.",
  distributorExtractPods:
    "Kava extract PODs are the locations that bought a paid Kava Extract line through this distributor in the last 12 months, or 1 when it bought Kava Extract from Leilo and has no sales through. Never added to the other PODs.",
  distributorFlakesPods:
    "Kava flakes PODs are the locations that bought a paid Kava Flakes line through this distributor in the last 12 months, or 1 when it bought Kava Flakes from Leilo and has no sales through. Never added to the other PODs.",
  distributorLastOrder: "The later of the last order this distributor placed and the last retailer order through it.",
  noThroughData:
    "No retailer orders are attributed to this distributor, so sales through, accounts served, and locations served are blank, not zero.",
} as const;

export const NO_THROUGH_DATA = "No sales through data provided";
