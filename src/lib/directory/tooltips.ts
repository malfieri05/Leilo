/** Hover copy for the directory pages. One place so the wording stays the same everywhere. */
export const DIRECTORY_TIPS = {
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
    "SKUs carried is the number of distinct SKUs ordered in the last 90 days, counted up to the end of the selected period.",
  keheLocations:
    "The KEHE directory count excludes distributor-named companies, so it can be a few lower than the KEHE page, which counts every company on a KEHE order.",
  firstOrderDate: "The date of the first paid order Leilo sold to this distributor (the first paid invoice to them).",
  fillRate: "Fill rate is product dollars shipped divided by dollars ordered. Only KEHE reports it. Other distributors show Not tracked.",
  noThroughData:
    "No retailer orders are attributed to this distributor, so sales through, accounts served, and locations served are blank, not zero.",
} as const;

export const NO_THROUGH_DATA = "No sales through data provided";
